export const LOOK_U = `
  lk0: vec4f, lk1: vec4f, lk2: vec4f, lk3: vec4f, lk4: vec4f, lk5: vec4f, lk6: vec4f, lk7: vec4f, lk8: vec4f, lk9: vec4f, lk10: vec4f,`;

const COMMON = /* wgsl */ `
var<private> lkC: vec4f = vec4f(0.0);
var<private> lkR: u32 = 0u;
var<private> lkC2: vec4f = vec4f(0.0);
var<private> lkN: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> lkF: vec3f = vec3f(0.0, 1.0, 0.0);   // fill normal
var<private> lkFold: f32 = 0.0;
var<private> lkT: f32 = 0.5;
var<private> lkOpen: f32 = 0.8;
var<private> lkP: vec3f = vec3f(0.0);
var<private> lkCN: vec3f = vec3f(0.0, 1.0, 0.0);
fn lkLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn lkHz(v: vec3f) -> vec3f { return normalize(vec3f(v.x + 1e-5, 0.0, v.z)); }
// brightness the final grade adds to reddish mid-tones
fn lkLift(c: vec3f) -> f32 {
  let mx = max(max(c.r, c.g), max(c.b, 1e-5)); let red = (c.r - c.g) / mx;
  let ev = log2(max(lkLum(c), 1e-6) / 0.18);
  let coat = smoothstep(0.30, 0.45, red) * smoothstep(-5.0, -3.4, ev) * (1.0 - smoothstep(-1.2, 0.6, ev));
  let om = saturate((c.r - c.b) / mx * 2.2) * saturate(red * 3.0) * smoothstep(0.15, 0.4, (mx - min(c.r, min(c.g, c.b))) / mx);
  return exp2(0.667 * coat) * (1.0 + 0.45 * om);
}
fn lkKeep(a: vec3f, b: vec3f) -> vec3f { let c = b * (lkLum(a) / max(lkLum(b), 1e-6)); return c * clamp(lkLift(a) / lkLift(c), 0.75, 1.6); }
// the fold ahead of the thigh and the lower belly, in rest space
fn lkFoldAt(p: vec3f) -> f32 {
  let a = (p.x + 0.058) / 0.04; let b = (p.y - 0.26) / 0.035;
  let fold = exp(-(a * a + b * b)) * smoothstep(0.015, 0.04, abs(p.z));
  let belly = smoothstep(-0.12, -0.07, p.x) * (1.0 - smoothstep(0.08, 0.14, p.x)) * (1.0 - smoothstep(0.235, 0.285, p.y)) * smoothstep(0.17, 0.21, p.y);
  return saturate(max(fold * 1.4, belly * u.lk7.x)) * (1.0 - gTail);
}
fn lkSetup(p: vec3f, N: vec3f, R: mat3x3f, C: vec3f) {
  lkN = N; lkF = N; lkP = p; lkFold = 0.0; lkCN = N;
  if (lkR == 2u && u.lk0.y > 0.0) {
    // one smooth barrel for the chest, so the join between jaw and neck fur does not show
    let w = saturate(u.lk0.y * lkC.y) * u.lk7.z;
    let q = vec3f((p.x - 0.17) / 0.07, (p.y - 0.36) / 0.12, p.z / 0.06);
    let cn = normalize(q + vec3f(0.3, 0.0, 0.0));
    lkCN = normalize(mix(N, normalize(R * cn), 0.75));
    gBody = mix(gBody, u.lk8.z * (1.0 - smoothstep(0.2, 0.32, p.x)), saturate(w));
    lkF = normalize(mix(N, lkCN, 0.6 * saturate(w)));
  }
  if (u.lk0.z > 0.0 && p.x < 0.14 && p.x > -0.14 && p.y < 0.34 && p.y > 0.17 && earMode == 0u) {
    lkFold = lkFoldAt(p) * u.lk0.z * (1.0 - paleOf(C));
    if (lkFold > 0.001) {
      // ease the fill normal out of the crease toward the side of the body
      let n = normalize(transpose(R) * N);
      let rf = normalize(vec3f(n.x * 0.3, max(n.y, -0.5) * 0.6 + 0.12, sign(p.z + 1e-5)));
      lkF = normalize(R * normalize(mix(n, rf, saturate(0.8 * lkFold * u.lk3.y))));
      gForm = mix(gForm, max(gForm, 0.05), saturate(lkFold * u.lk3.y));
    }
  }
}
fn lkFillN(n: vec3f) -> vec3f { return select(n, lkF, lkFold > 0.001 || (lkR == 2u && u.lk0.y > 0.0)); }
fn lkRuffK() -> f32 { return 1.0 - saturate(u.lk2.w * u.lk9.z); }
fn lkSockK(d: f32) -> f32 {
  // trade the broad muddy socket for a tighter dark ring
  let k = saturate(u.lk2.y * u.lk3.z);
  return mix(1.0, mix(1.1, 0.35, smoothstep(1.3, 2.1, d)), k);
}

fn lkFlank(c0: vec3f, dd: vec3f, ab: vec3f) -> vec3f {
  var c = c0; let keep = 1.0 - gSnow;
  let fill = saturate(lkLum(ab) / max(lkLum(dd + ab), 1e-6));
  let E = lkLum(u.lightCol.rgb) / PI;

  // ---- flank smudge
  if (lkFold > 0.001) {
    let w = saturate(lkFold) * keep;
    let l = max(lkLum(c), 1e-6);
    // hold hue and saturation near those of the surrounding flank
    let tgt = vec3f(1.0, u.lk4.x, u.lk4.y);
    // never push a pixel that is already redder than the target
    let yel = smoothstep(u.lk4.x - 0.06, u.lk4.x + 0.04, c.g / max(c.r, 1e-6));
    let t2 = mix(c / l, tgt / lkLum(tgt), saturate(u.lk4.z * w * u.lk3.y) * mix(0.3, 1.0, fill) * mix(0.4, 1.0, yel));
    // lift only what sits below the level of the surrounding flank
    let core = smoothstep(0.3, 1.0, w);
    let need = clamp(u.lk7.y * E / l, 1.0, u.lk1.z);
    c = lkKeep(c, t2) * mix(1.0, need, core * mix(0.3, 1.0, fill));
  }
  return c;
}
fn lkGriz(c0: vec3f) -> vec3f {
  var c = c0; let keep = 1.0 - gSnow;
  // ---- grizzled groups of guard hairs
  if (lkR == 1u && u.lk0.w > 0.0) {
    let w = u.lk0.w * lkC.y * keep;
    let s = lkC.x;
    let l = max(lkLum(c), 1e-6);
    // each group carries its band at its own place along the hair, which breaks long strokes into short flecks
    let at = 0.62 + 0.25 * lkC.z;
    let win = exp(-((lkT - at) * (lkT - at)) * u.lk5.x);
    let band = s * select(u.lk8.x * mix(0.45, 1.0, win), u.lk8.y * win, s > 0.0) - u.lk5.y;
    // pale bands lose chroma, dark hairs gain a little
    let ds = u.lk5.z * saturate(s * w) * win;
    c = max(mix(vec3f(l), c, 1.0 + u.lk5.w - ds), vec3f(0.0)) * exp2(clamp(band * w, -1.3, 1.3) + 0.5 * ds) * mix(1.0, u.lk1.w, saturate(w));
  }

  return c;
}
fn lkPost(c0: vec3f, dd: vec3f, ab: vec3f) -> vec3f {
  if (gCoat <= 0.0 || (lkR == 0u && lkFold <= 0.001)) { return c0; }
  var c = c0;
  if (lkFold > 0.001) { c = lkFlank(c, dd, ab); }
  if (lkR == 1u) { return lkGriz(c); }
  if (lkR < 2u) { return c; }
  return lkRest(c, dd, ab);
}
fn lkRest(c0: vec3f, dd: vec3f, ab: vec3f) -> vec3f {
  var c = c0; let keep = 1.0 - gSnow;
  let fill = saturate(lkLum(ab) / max(lkLum(dd + ab), 1e-6));
  let E = lkLum(u.lightCol.rgb) / PI;
  let N = lkN; let V = gView;
  let lh = lkHz(u.light.xyz); let vh = lkHz(V);
  var side = lh - vh * dot(lh, vh); side = side / max(length(side), 0.35);

  // ---- pale chest
  if (lkR == 2u && u.lk0.y > 0.0) {
    let w = saturate(u.lk0.y * lkC.y) * keep; let k = u.lk1.x * u.lk0.y;
    // modelling from the bright sky, drawn toward the viewer's side so the chest turns
    let K = normalize(side * 0.6 + vh * 0.6 + vec3f(0.0, 0.6, 0.0));
    let m = clamp(dot(lkCN, K) - u.lk6.x, -1.0, 1.0);
    let depth = (lkT - 0.7) * 1.2 + (lkOpen - 0.65) * 0.5;
    let low = mix(-0.28, 0.12, smoothstep(0.1, 0.75, lkC.w)) + u.lk8.w * exp(-dot((lkP.xy - vec2f(0.25, 0.315)) / vec2f(0.035, 0.025), (lkP.xy - vec2f(0.25, 0.315)) / vec2f(0.035, 0.025)));
    let ev = (u.lk6.y * m + u.lk6.z * lkC.x * smoothstep(0.0, 0.6, lkT + 0.2) + 0.3 * depth + low + 0.06 * lkC.z) * k;
    // light scattered inside pale fur warms a little in the recesses
    let rec = saturate(0.4 - ev);
    let tint = mix(vec3f(1.0), mix(vec3f(1.02, 1.0, 0.97), vec3f(1.05, 1.0, 0.94), rec), saturate(u.lk3.w));
    let c2 = c * tint / lkLum(tint) * exp2(clamp(ev, -1.4, 0.8)) * u.lk1.y;
    c = mix(c, c2, w * mix(0.6, 1.0, fill));
  }

  // ---- stockings
  if (lkR == 3u && u.lk0.x > 0.0) {
    let w = u.lk0.x * lkC.y * keep;
    let K = normalize(side * 0.75 + vh * 0.65 + vec3f(0.0, 0.3, 0.0));
    let lam = smoothstep(u.lk7.w, 1.0, dot(N, K));
    let tex = (0.75 + 0.45 * lkC.x) * (0.6 + 0.8 * gSeed) * mix(0.6, 1.2, lkT);
    let toe = lkC.z;
    let a = u.lk6.w * lam * lam * tex * (1.0 - 0.4 * lkC.w) + 0.7 * u.lk6.w * max(toe, 0.0) * (0.5 + 0.5 * saturate(dot(N, K) + 0.5)) * (0.85 + 0.3 * gSeed);
    // a little cool sky on the upper surfaces
    let sky = 0.0025 * saturate(N.y * 0.8 + 0.3) * tex;
    c = c * (1.0 + 0.5 * min(toe, 0.0) * saturate(w)) + (vec3f(1.5, 0.92, 0.62) * a + vec3f(0.95, 1.0, 1.1) * sky) * (E * w);
  }

  // ---- face
  let fc = select(lkC2, lkC, lkR == 4u);
  if (fc.w > 0.0 && u.lk2.w > 0.0) {
    let w = saturate(u.lk2.w) * fc.w * keep;
    let wh = fc.y; let sharp = smoothstep(0.3, 0.7, wh);
    let l = max(lkLum(c), 1e-6);
    // crisper split between rust and white
    let kc = u.lk9.x * w;
    let rust = 1.0 - sharp;
    var f = max(mix(vec3f(l), c, 1.0 + (u.lk10.y * rust - 0.25 * sharp) * kc), vec3f(0.0));
    f = lkKeep(c, f);
    f *= exp2(kc * (u.lk9.w * (sharp - wh) * 3.0 + u.lk9.w * sharp - 0.4 * u.lk9.w * rust));
    // modelling over the skull
    let K = normalize(side * 0.6 + vh * 0.5 + vec3f(0.0, 0.8, 0.0));
    let m = clamp(dot(lkCN, K) - 0.35, -1.0, 1.0);
    f *= exp2(w * (u.lk10.x * m * fill + 0.18 * fc.x * rust - u.lk9.y * fc.z));
    // sunlit face keeps its colour
    let sun = (1.0 - fill) * w;
    let lf = max(lkLum(f), 1e-6);
    let cap = 0.35 * E;
    let roll = select(1.0, (cap * (1.0 + log(lf / cap))) / lf, lf > cap);
    f = mix(f, max(mix(vec3f(lf), f, 1.0 + 0.3 * rust), vec3f(0.0)) * roll, sun * saturate(u.lk9.x));
    c = f * mix(1.0, u.lk10.z, w);
  }

  return c;
}
`;

const STRAND = /* wgsl */ `
  if (!whisk && arrayLength(&heads) > u.counts.w * 3u + s) {
    let lq = heads[u.counts.w * 3u + s]; lkC = unpack4x8snorm(lq.x); lkR = lq.y; lkC2 = unpack4x8snorm(lq.z);
  }
  lkSetup(anr, N, R, mid.c.rgb);
`;

function splice(code, R, tag) {
  for (const [a, b] of R) {
    if (!code.includes(a)) {
      console.warn('[look] ' + tag + ' hook missing: ' + a);
      continue;
    }
    code = code.replace(a, () => b);
  }
  return code;
}

export const lookUniforms = (code) =>
  splice(code, [['direct light on the tail\n};', 'direct light on the tail' + LOOK_U + '\n};']], 'u');

export const lookLight = (code) =>
  splice(
    code,
    [
      [
        'fn seatAt(p: vec3f, N: vec3f, C: vec3f, jit: f32) {',
        COMMON + 'fn seatAt(p: vec3f, N: vec3f, C: vec3f, jit: f32) {\n  let lkS = lkFillN(fgFill(N));',
      ],
      ['let side = clamp(dot(fgFill(N), K) * 1.3', 'let side = clamp(dot(lkS, K) * 1.3'],
      [
        'let sk = (1.0 - smoothstep(1.2, 3.2, distance(p, e.xyz) / max(e.w, 1e-3))) * u.n1.x;',
        'let lkd = distance(p, e.xyz) / max(e.w, 1e-3); let sk = (1.0 - smoothstep(1.2, 3.2, lkd)) * u.n1.x * lkSockK(lkd);',
      ],
      [
        'g *= 1.0 - 0.6 * sk; s *= 1.0 + 0.3 * sk;',
        'g *= 1.0 - 0.6 * sk; s *= 1.0 + 0.3 * sk * (1.0 - 1.5 * saturate(u.lk2.y * u.lk3.z));',
      ],
      ['smoothstep(0.012, 0.03, abs(p.z)) * u.n2.w;', 'smoothstep(0.012, 0.03, abs(p.z)) * u.n2.w * lkRuffK();'],
      ['  let tot = gradeCoat(dd + ab);', '  let tot = lkPost(gradeCoat(dd + ab), dd, ab);'],
      [
        'var a = fgAmb(ambT(C, fgFill(N), saturate(ao)));',
        'var a = fgAmb(ambT(C, lkFillN(fgFill(N)), saturate(mix(ao, max(ao, 0.85), saturate(lkFold) * 0.7))));',
      ],
    ],
    'light',
  );

export const lookStrand = (code) =>
  splice(
    code,
    [
      ['  zoneAt(anr, Nr); seatAt(', STRAND + '  zoneAt(anr, Nr); seatAt('],
      ['    setZoneC(qc);\n', '    setZoneC(qc); lkT = t; lkOpen = q.d.x;\n'],
    ],
    'strand',
  );

export const lookBody = (code) =>
  splice(
    code,
    [
      [
        'seatAt(i.r, N, C, 0.0); C = coatC(seatCol(C));',
        'lkSetup(i.r, N, R, C); seatAt(i.r, N, C, 0.0); C = coatC(seatCol(C));',
      ],
      [
        'let l = lit(o, ambT(C, N, ao * mix(1.0, open, 0.6 * u.tune.z) * ck));',
        'let l = lit(o, ambT(C, select(N, lkF, lkFold > 0.0), ao * mix(1.0, open, 0.6 * u.tune.z) * ck));',
      ],
      [
        'return vec3f(sqrt(r2) * (1.0 + 0.4 * hh * hh * hv * hv / (r2 * r2 + 1e-4)), hv, hh);',
        'return vec3f(sqrt(r2) * (1.0 + (0.4 + 0.8 * saturate(u.lk2.y)) * hh * hh * hv * hv / (r2 * r2 + 1e-4)), hv, hh);',
      ],
      [
        'la = mix(la, kr * ambAt(Rb * e.gaze.xyz)',
        'la = mix(la, kr * mix(vec3f(1.0), vec3f(1.6, 1.4, 1.1) * (mix(0.8, 1.35, ss(0.6, -0.5, up)) * mix(1.1, 0.6, ss(0.75, 1.0, rn))), saturate(u.lk2.y * u.lk3.z)) * ambAt(Rb * e.gaze.xyz)',
      ],
      [
        'la += skyC * (glint * 1.1 * u.fB.y * u.m0.w);',
        'la += skyC * (glint * 1.1 * u.fB.y * u.m0.w * (1.0 + 0.3 * saturate(u.lk2.y)));',
      ],
    ],
    'body',
  );
