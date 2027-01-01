const FN = /* wgsl */ `
fn flcOn() -> f32 { return select(flP(10).x, 0.0, u.light.w > 0.5); }
fn flcK(i: i32, c: i32, d: f32) -> f32 { return mix(d, flP(i)[c], flcOn()); }
// Irradiance / pi on the coat facing n, from three directions solved once per frame (rows 40-42).
fn flcEnv(n: vec3f) -> vec3f {
  if (flP(52).w > 0.0) { return giCoat(n); }
  let U = flP(40); let S = flP(41); let D = flP(42);
  let e = mix(S.rgb, select(D.rgb, U.rgb, n.y > 0.0), abs(n.y));
  // the side away from the sun looks at snow in the body's own shadow
  let away = 1.0 - smoothstep(-0.8, 0.3, dot(n.xz, vec2f(S.w, D.w)));
  return e * (1.0 - U.w * away * (0.75 - 0.25 * n.y));
}
var<private> flcPale: f32 = 0.0;
var<private> flcIn: f32 = 0.0;
var<private> flcN: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> flcZ: vec4f = vec4f(0.0);   // x grizzled zone, y fine tone of this group of hairs, z pale tip, w 1 on a strand
var<private> flcT: f32 = 0.6;
var<private> flcO: f32 = 0.8;
var<private> flcH: f32 = 0.0;   // 1 on the head
// Eyes, nose and snow caught in the coat keep the fill they were balanced for.
fn flcOut() -> vec3f { let r = flP(15).w; return vec3f(select(1.0, r, r > 0.0 && flcIn <= 0.0)); }
// Once per strand: where on the body it grows, and the tone of its small group of hairs.
fn flcZone(p: vec3f, nr: vec3f) {
  let G = flP(15).x;
  flcZ = vec4f(0.0, 0.0, 0.0, 1.0);
  flcH = smoothstep(0.17, 0.27, p.x) * smoothstep(0.2, 0.28, p.y);
  if (G <= 0.0 || flcOn() <= 0.0 || earMode > 0u) { return; }
  let f = (p.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05);
  let up = p.y - u.m8.z;
  let trunk = smoothstep(-0.16, -0.06, up) * (1.0 - smoothstep(0.85, 1.25, f));
  let rear = 1.0 - smoothstep(0.15, 0.7, f);
  let zone = max(trunk * max(smoothstep(0.15, 0.8, nr.y), 0.6 * rear * smoothstep(-0.3, 0.4, nr.y)), gTail * mix(0.2, 0.6, smoothstep(-0.3, 0.6, nr.y)));
  // groups about 5 mm across and 12 mm along the flow; they merge into an even tone once smaller than a few pixels
  let px = length(u.center.xyz - frame.camPos.xyz) / max(u.misc.z, 1.0);
  let fine = 1.0 - smoothstep(0.0018, 0.005, px);
  var tone = 0.0; var tip = 0.0;
  if (fine > 0.0) {
    let q = p * vec3f(90.0, 190.0, 190.0);
    let n1 = vnoise3(q + 7.0); let n2 = vnoise3(q * 1.9 + 31.0);
    tone = clamp((n1 - 0.5) * 2.6 + (n2 - 0.5) * 1.6 + (gSeed - 0.5) * 0.9, -1.2, 1.2) * fine;
    tip = smoothstep(0.56, 0.72, n2 * 0.6 + gSeed * 0.4 + 0.05) * fine;
  }
  flcZ = vec4f(zone * (1.0 - faceK), tone, tip, 1.0);
}
fn flcAmb(C: vec3f, N: vec3f, ao: f32, old: vec3f) -> vec3f {
  let cm = max(max(C.r, C.g), max(C.b, 1e-4));
  flcPale = smoothstep(0.2, 0.5, flLum(C)) * (1.0 - smoothstep(0.3, 0.6, (cm - min(min(C.r, C.g), C.b)) / cm));
  flcN = N;
  let k = flcOn(); if (k <= 0.0) { return old; }
  let vis = saturate(ao * 1.1);
  let occ = vec3f(vis) + (1.0 - vis) * C * 0.6 * (0.3 + 0.7 * vis);
  let env = flcEnv(N);
  let a = C * env * occ * exp2(0.45 * clamp(gForm, -1.2, 1.2) * flP(13).x);
  // the coat's own modelling, carried at the level and colour of the light that is really there
  let ref_ = max(flLum(ambAt0(vec3f(0.6, 0.8, 0.0))), 1e-4);
  let gio = flP(52).w > 0.0;
  let here = flLum(select(flP(40).rgb * 0.8 + flP(41).rgb * 0.2, flP(42).rgb, gio));
  let hueE = env / max(flLum(env), 1e-5);
  let lead = select(1.0, pow(clamp(flLum(env) / max(here, 1e-4), 0.4, 2.2), flP(48).z), gio);
  let kept = old * clamp(here / ref_, 0.12, 3.0) * lead * mix(vec3f(1.0), hueE, select(0.5, 0.7, gio));
  return mix(old, mix(a, kept, flP(13).y), k);
}
fn flcDirect(d: vec3f, a: vec3f) -> vec3f {
  let k = flcOn(); if (k <= 0.0 || gCoat <= 0.0) { return d; }
  var o = flSat(d, flP(13).z) * flP(11).z;
  let ref_ = max(flLum(u.lightCol.rgb) / PI * 0.5, 0.05); let l = flLum(o);
  o /= 1.0 + flP(13).w * max(l / ref_ - 0.6, 0.0);
  return mix(d, mix(o, d, gSnow), k);
}
fn flcPost(c: vec3f) -> vec3f {
  let k = flcOn(); if (k <= 0.0 || gCoat <= 0.0) { return c; }
  // richer mid tones; pale hairs stay near cream
  let mx = max(c.r, max(c.g, c.b)); let ch = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-5);
  let s = mix(1.0, flP(10).w, smoothstep(0.1, 0.4, ch) * (1.0 - 0.6 * smoothstep(0.8, 1.0, ch)));
  let w = k * (1.0 - gSnow);
  var o = flSat(c, mix(1.0, s, w));
  // hold the russet coat in its range whichever flank the camera sees: a gain from the pose, then a soft shoulder
  let H = flP(43);
  let red = smoothstep(0.12, 0.4, ch) * smoothstep(0.0, 0.15, (c.r - c.b) / max(mx, 1e-5));
  let l = max(flLum(o), 1e-5) * H.x;
  let x = l / H.y;
  let held = select(l, H.y * pow(max(x, 1.0), 1.0 - H.z), x > 1.0);
  // the face gives up less, so it stays readable through the turn
  let fh = saturate((flP(61).y - 1.0) * 5.0) * flcH;
  let heldF = mix(held, max(held, held / max(H.x, 0.3) * mix(H.x, 1.0, 0.6)), fh);
  o *= mix(1.0, heldF / max(flLum(o), 1e-5), w * red) * mix(1.0, mix(1.0, H.x, 0.35), w * (1.0 - red));
  o = flSat(o, mix(1.0, mix(1.0, H.w, smoothstep(0.7, 1.6, x)) * flP(48).x, w * red));
  // toward russet: a touch less green, less blue
  if (flP(15).x > 0.0) { o *= mix(vec3f(1.0), vec3f(1.03, 0.995, 0.9), w * red); }
  let Q = flP(62);
  let R = flP(15);
  if (Q.x > 0.0) {
    // seen small, the coat carries more colour and weight
    o = flSat(o * mix(1.0, Q.z, w), mix(1.0, Q.w, w * red));
    let pale = max(flcPale, 1.0 - red);
    // broad form over the whole body: the side toward the bright sky around the sun leads, the far side and
    // the underside fall away
    let S = vec3f(flP(41).w, 0.0, flP(42).w);
    let K = normalize(S + vec3f(0.0, 0.55, 0.0));
    let m = dot(flcN, K) - 0.1 + 0.25 * clamp(gForm, -1.0, 1.0);
    let shape = exp2(clamp(m, -1.0, 1.0) * R.z * mix(1.0, 0.6, gTail) * select(1.0, 0.3, earMode > 0u));
    o *= mix(1.0, mix(shape, max(shape, 0.85), flcH) * mix(1.0, max(flP(61).y, 1.0), flcH), w);
    // grizzled back and rump: less colour and weight overall, short pale tips over deeper gaps
    let g = R.x * flcZ.x * w * (1.0 - pale);
    if (g > 0.0) {
      let band = smoothstep(0.35, 0.7, flcT) ;
      let tip = flcZ.z * band * min(g, 1.5);
      let lg = max(flLum(o), 1e-5);
      var gz = flSat(o, 1.0 - 0.16 * min(g, 1.5) + 0.12 * saturate(-flcZ.y) * min(g, 1.5)) * exp2((-0.15 + 0.3 * flcZ.y * (0.5 + 0.5 * band)) * g);
      gz = mix(gz, mix(o / lg, vec3f(1.2, 0.98, 0.78), 0.6) * lg * 1.6, 0.5 * saturate(tip));
      o = gz;
    } else if (R.x > 0.0) { o *= exp2(0.14 * flcZ.y * min(R.x, 1.5) * w * (1.0 - pale)); }
    // pale fur on cheek and bib sits below sunlit snow, near neutral, and shows its strands
    let pw = w * pale;
    if (R.y > 0.0 && pw > 0.0) {
      let lp0 = max(flLum(o), 1e-5);
      let tex = exp2((0.22 * flcZ.y + 0.7 * (flcT - 0.7) + 0.6 * clamp(flcO - 0.8, -0.5, 0.2)) * flcZ.w * select(1.0, 0.0, earMode > 0u));
      let pc = mix(o / lp0, vec3f(1.0, 1.0, 1.0), 0.5) * lp0 * R.y * tex;
      o = mix(o, pc, pw);
    }
    let lp = max(flLum(o), 1e-5); let xp = lp / Q.x;
    let heldP = select(lp, Q.x * pow(max(xp, 1.0), Q.y), xp > 1.0);
    o *= mix(1.0, heldP / lp, pw);
  }
  return o;
}
`;

const EDITS = [
  [
    'fn ambAt(n: vec3f) -> vec3f {',
    'fn ambAt(n: vec3f) -> vec3f { let o = ambAt0(n); let k = flcOn(); if (k <= 0.0) { return o; } return mix(o, flcEnv(n) * flcOut(), select(k * 0.6, k, flP(52).w > 0.0)); }\nfn ambAt0(n: vec3f) -> vec3f {',
  ],
  [
    'fn ambT(C0: vec3f, N: vec3f, ao0: f32) -> vec3f {',
    'fn ambT(C0: vec3f, N: vec3f, ao0: f32) -> vec3f { flcIn = 1.0; let old = ambTOld(C0, N, ao0); flcIn = 0.0; return flcAmb(C0, N, mix(ao0, max(ao0, 0.6), u.n2.z * gBody), old); }\nfn ambTOld(C0: vec3f, N: vec3f, ao0: f32) -> vec3f {',
  ],
  ['leak * openSun * max(vis.y, 0.6 * f)', 'leak * openSun * max(vis.y, 0.6 * f * flcK(11, 0, 1.0))'],
  [
    'let vis2 = mix(mix(max(vis.y, 0.45 * openSun), vis.y, smoothstep(0.05, 0.4, nl)), max(vis.y, 0.6 * openSun), gTail);',
    'let flk = flcK(11, 0, 1.0);\n  let vis2 = mix(mix(max(vis.y, 0.45 * openSun * flk), vis.y, smoothstep(0.05, 0.4, nl)), max(vis.y, 0.6 * openSun * flk), gTail);',
  ],
  ['tr *= u.fA.z * rimOK', 'tr *= flcK(11, 1, 1.0) * u.fA.z * rimOK'],
  [
    'softT * softT * openSun * mix(0.5, 1.0, vis.y)',
    'softT * softT * openSun * mix(0.5 * flk, 1.0, vis.y) * mix(0.35, 1.0, flk)',
  ],
  [
    'let aa = max(a, vec3f(0.0)) * am + gLeg * vec3f(1.0, 0.86, 0.74);',
    'let aa = max(a, vec3f(0.0)) * am + gLeg * vec3f(1.0, 0.86, 0.74) * flcK(11, 0, 1.0);',
  ],
  ['max(vis.y, 0.15 * openSun)', 'max(vis.y, 0.15 * openSun * flcK(11, 0, 1.0))'],
  ['fn zoneAt(p: vec3f, nr: vec3f) {', 'fn zoneAt(p: vec3f, nr: vec3f) { flcZone(p, nr);'],
  [
    'fgLeg = mix(vec3f(1.0), vec3f(1.6, 0.9, 0.5), k3.x) *',
    'fgLeg = flcK(11, 0, 1.0) * mix(vec3f(1.0), vec3f(1.6, 0.9, 0.5), k3.x) *',
  ],
];

export const coatLog = { hit: 0, miss: [] };
export function coatHook(code) {
  if (
    !code.includes('// keylight begin') ||
    !code.includes('fn lit(d: vec3f, a: vec3f) -> Lit {') ||
    !code.includes('const LW = vec3f(0.2126, 0.7152, 0.0722);')
  )
    return code;
  const miss = [];
  code = code.replace('const LW = vec3f(0.2126, 0.7152, 0.0722);', (m) => m + FN);
  for (const [a, b] of EDITS) {
    if (code.includes(a)) code = code.replace(a, () => b);
    else if (!a.startsWith('fgLeg')) miss.push(a.slice(0, 40));
  }
  code = code.replace(/(setZoneC\(qc\);)/, '$1 flcT = t; flcO = q.d.x;');
  if (!code.includes('flcT = t;'))
    code = code.replace(
      'flcZ = vec4f(zone * (1.0 - faceK), tone, tip, 1.0);',
      'flcZ = vec4f(zone * (1.0 - faceK), 0.0, 0.0, 0.0);',
    );
  const m = /let tot = ([^;]*dd \+ ab[^;]*);\s*return Lit\(tot, saturate\(dot\(aa, lw\)/.exec(code);
  if (m)
    code = code.replace(
      m[0],
      () => `dd = flcDirect(dd, ab);\n  let tot = flcPost(${m[1]});\n  return Lit(tot, saturate(dot(ab, lw)`,
    );
  else miss.push('tot');
  coatLog.hit++;
  coatLog.miss = miss;
  return code;
}
