import { NAVE_FRAME } from '../flow.js';

const f4 = (v) => Number(v).toFixed(4);
const v2 = (a) => `vec2f(${f4(a[0])}, ${f4(a[1])})`;

const POND_FIT = {
  rings: 0,
  reach: 1.4,
  groups: 1,
  farw: 0,
  sheen: 1,
  soft: 0,
  glaze: 1,
  gsoft: 0,
  turn: 0,
  elev: 0,
  stretch: 1,
  gbend: 1,
  face: 0,
  squeeze: 2,
  fgain: 1,
  fbend: 0.5,
  tame: 0,
  refl: 1,
  tail: 1,
  dark: 1,
  mirb: 0,
  swell: 0,
  rbend: 1,
  crest: 0,
};

function editor(src, miss, tag) {
  const E = {
    s: src,
    ok: true,
    rep(a, b) {
      if (typeof a === 'string' ? !E.s.includes(a) : !a.test(E.s)) {
        E.ok = false;
        miss.push(tag + ': ' + String(a).slice(0, 60));
        return E;
      }
      E.s = E.s.replace(a, typeof b === 'function' ? b : () => b);
      return E;
    },
  };
  return E;
}

function pondCode(F, k) {
  return /* wgsl */ `
const wtrNaveFitFO = ${v2([F.c[0], F.c[2]])}; const wtrNaveFitFX = ${v2(F.ex)}; const wtrNaveFitFZ = ${v2(F.ef)};
var<private> wtrNaveFitRing: f32 = 0.0;

fn wtrNaveFitArc(d: vec2f, t: f32, per: f32, lam: f32, seed: f32, fp: f32, vd: vec2f, el: f32, warp: f32, jit: f32) -> vec2f {
  let k0 = 6.2832 / lam; let c = 0.5 * sqrt(9.81 / k0); let r0 = length(d);
  let u = (t - r0 / c) / per + 100.0 + seed * 0.31; let j0 = floor(u); var o = vec2f(0.0);
  for (var n = -1; n <= 1; n++) {
    let j = j0 + f32(n); let h = hash33(vec3f(j, seed * 5.3, 1.7)); let h2 = hash33(vec3f(j, seed * 2.9, 7.3));
    let q = d - (h2.xy - 0.5) * jit; let lq = length(q) + 1e-4; let dir = q / lq;
    let age = (u - j - 0.1 - 0.8 * h.x) * per;
    let x = (lq - r0) + warp - age * c; let w = min(lam * (0.8 + 0.9 * h.y) + 0.05 * r0, per * c * 0.5); let e = x / w;
    if (abs(e) > 1.8) { continue; }
    let kk = k0 * (0.8 + 0.5 * h2.z); let tau = max(r0 / c + age, 0.0);
    let ph = kk * (x - 0.125 / w * x * x) - kk * c * tau + h.z * 6.283;
    let a = h.z * 6.2832; let span = mix(0.7, 0.0, fract(h.x * 7.31));
    let side = max(smoothstep(span - 0.3, span + 0.4, dot(dir, vec2f(cos(a), sin(a)))), 0.45 * (1.0 - smoothstep(0.1, 0.4, r0)));
    let rag = 0.15 + 1.4 * smoothstep(0.38, 0.62, tnoise(dir * (0.45 + 0.45 * r0) + h2.yx * 4.0));
    let st = fract(h.y * 5.17);
    o += dir * cos(ph) * exp(-e * e * 1.5) * (0.3 + 1.3 * st * st + 0.3 * st) * side * rag * wtrNaveVis(dir, kk, fp, vd, el) * smoothstep(0.0, 0.25, tau);
  }
  return o;
}
fn wtrNaveFitRings(p: vec2f, d: vec2f, l: f32, t: f32, fp: f32, vd: vec2f, el: f32, n1: vec4f, n2: vec4f, up: f32) -> vec2f {
  var o = vec2f(0.0); wtrNaveFitRing = 0.0;
  let A = ${k('rings')} * wtrNaveKn(0); let rc = ${k('reach')} * wtrNaveKn(1);
  let warp = (n1.x * 0.2 + n2.y * 0.025) * min(l * 1.5, 1.6);
  if (A > 0.0 && l < rc * 2.6) {
    let sp = inverseSqrt(1.0 + l / 0.7) * (1.0 - smoothstep(rc * 1.6, rc * 2.6, l));
    var w = wtrNaveFitArc(d, t, 1.0, 0.16, 11.0, fp, vd, el, warp, 0.4) * sp * exp(-l / (1.5 * rc));
    w += wtrNaveFitArc(d, t, 0.8, 0.11, 12.0, fp, vd, el, warp + n1.z * 0.08, 0.5) * sp * exp(-l / (1.1 * rc));
    w += wtrNaveFitArc(d, t, 0.65, 0.08, 13.0, fp, vd, el, warp * 0.8 + n1.w * 0.07, 0.55) * sp * exp(-l / (0.8 * rc));
    if (l < rc * 1.2) {
      w += wtrNaveFitArc(d, t, 0.5, 0.055, 14.0, fp, vd, el, warp * 0.6, 0.25) * exp(-l / (0.5 * rc)) * 1.2;
    }
    o = w * 0.22 * A * smoothstep(0.0, 0.06, l);
    wtrNaveFitRing = 0.1 * A * sp * exp(-l / (1.3 * rc));
  }
  let fw = ${k('farw')} * wtrNaveKn(0) * smoothstep(1.4, 3.0, l);
  if (fw > 0.0) {
    let n3 = tnoise4(p * 0.22 + 0.53) - 0.5; let w3 = n1.x * 0.2 + n3.x * 0.6;
    var q = wtrNaveFitArc(d, t, 1.2, 0.17, 15.0, fp, vd, el, w3, 0.9) * exp(-l / 8.0);
    q += wtrNaveFitArc(d, t, 1.0, 0.12, 16.0, fp, vd, el, w3 + n3.y * 0.4, 1.1) * 0.9 * exp(-l / 7.0);
    o += q * 0.08 * fw * mix(1.0, 0.6, smoothstep(0.3, 0.6, up));
  }
  return o;
}

fn wtrNaveFitFace(wp: vec3f, R: vec3f, lod: f32) -> vec4f {
  let rel = wp.xz - wtrNaveFitFO; let o = vec2f(dot(rel, wtrNaveFitFX), dot(rel, wtrNaveFitFZ));
  let rd = vec2f(dot(R.xz, wtrNaveFitFX), dot(R.xz, wtrNaveFitFZ));
  if (rd.y > -0.05) { return vec4f(0.0); }
  let tt = (0.35 - o.y) / rd.y; if (tt <= 0.0) { return vec4f(0.0); }
  let h0 = R.y * tt; let hx = o.x + rd.x * tt; let hy = h0 * ${k('squeeze')} + 0.5 * smoothstep(0.0, 0.3, h0) * saturate(${k('squeeze')} - 1.0);
  let w = (1.0 - smoothstep(0.8, 1.6, abs(hx))) * (1.0 - smoothstep(2.8, 4.0, hy)) * smoothstep(0.05, 0.3, -rd.y) * smoothstep(0.0, 0.3, hy);
  if (w <= 0.0) { return vec4f(0.0); }
  let q = vec3f(wtrNaveFitFO.x + wtrNaveFitFX.x * hx + wtrNaveFitFZ.x * 0.35, wp.y + hy, wtrNaveFitFO.y + wtrNaveFitFX.y * hx + wtrNaveFitFZ.y * 0.35);
  let D = normalize(q - wtrNavePC + vec3f(0.0, 0.02, 0.0));
  var col = wtrNaveEnvAt(D, 0, lod).rgb * ambGain();
  let s = toUV(q); let e = min(s.xy, 1.0 - s.xy);
  let on = smoothstep(0.0, 0.08, min(e.x, e.y)) * step(0.1, s.z);
  if (on > 0.0) {
    col = mix(col, min(textureSampleLevel(matTex0, linSamp, s.xy, 1.0 + lod * 0.6).rgb, vec3f(30.0)), on);
  }
  return vec4f(col, w);
}
fn wtrNaveFitTame(c: vec3f, knee: f32, amt: f32) -> vec3f {
  let l = max(luma(c), 1e-5); return c / (1.0 + amt * l / max(knee, 1e-4));
}
`;
}

function fitPond(src, F, k, miss) {
  const E = editor(src, miss, 'pond');
  E.rep(
    'fn wtrNaveSlope(p: vec2f, t: f32) -> vec2f {',
    pondCode(F, k) + 'fn wtrNaveSlope(p: vec2f, t: f32) -> vec2f {',
  );
  E.rep('if (near > 0.03) {', `if (near > 0.03 && ${k('rings')} <= 0.0) {`);
  E.rep(/(\* mid \* 1\.3);/, (_, a) => `${a} * ${k('groups')} * select(1.0, 1.3, ${k('rings')} > 0.0);`);
  E.rep(
    /w \+= (wtrNaveGroups\([^;]*\+ 1e-3\)\) \* 1\.5);/,
    (_, a) => `if (${k('rings')} <= 0.0) { w += ${a} * ${k('groups')}; }`,
  );
  E.rep(
    'wtrNaveW = o * inverseSqrt(1.0 + dot(o, o) * 25.0); wtrNaveE = en;',
    `o += wtrNaveFitRings(p, d, l, t, fp, vd, el, n1, n2, abs(vc.y) / vl); en = max(en, wtrNaveFitRing);
  wtrNaveW = o * inverseSqrt(1.0 + dot(o, o) * 25.0); wtrNaveE = en;`,
  );
  E.rep(
    'var s = (a.xy * 0.9 + b.zw * 0.1) * 0.006;',
    `var s = (a.xy * 0.9 + b.zw * 0.1) * 0.006 + (a.zw * 0.5 + b.xy * 0.5) * 0.02 * ${k('swell')};`,
  );
  E.rep(/(var c = under \* mix\(0\.85, [\d.]+, head\))/, (_, a) => `${a} * ${k('dark')}`);
  E.rep('var strc = 1.0; var tint = vec3f(1.0);', 'var strc = 1.0; var tint = vec3f(1.0); var hcr = vec3f(0.0);');
  E.rep(/(let b = sl \+ wtrNaveW \* [\d.]+);/, (_, a) => `${a} - wtrNaveW * 1.3 * (1.0 - ${k('rbend')});`);
  E.rep(/(let bw = \(sl - wtrNaveW \* 0\.8\) \* 0\.5 \+ wtrNaveW \* [\d.]+);/, (_, a) => `${a} * ${k('gbend')};`);
  E.rep(
    /wtrNaveWindow\(Rw, e0, (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/,
    (_, a, b, c) => `wtrNaveWindow(Rw, e0, ${a} + ${k('turn')}, ${b} + ${k('elev')}, ${c} * ${k('stretch')})`,
  );
  E.rep(
    'let hi = wtrNaveEnvAt(D2, 1, lod * 0.4 + smoothstep(0.02, 0.08, wtrNaveE) * 0.6)',
    `let hi = wtrNaveEnvAt(D2, 1, lod * 0.4 + smoothstep(0.02, 0.08, wtrNaveE) * 0.6 + 2.0 * ${k('gsoft')})`,
  );
  E.rep(
    'let open = smoothstep(0.6, 1.4, rel);',
    `let open = smoothstep(0.6 - 0.1 * ${k('gsoft')}, 1.4 + 0.8 * ${k('gsoft')}, rel);`,
  );
  E.rep(/(let share = [^;]*);/, (_, a) => `${a} * ${k('glaze')};`);
  E.rep(
    'c += refl * cr * Fm * mix(1.0, 0.7, saturate(share));\n    c += leafc * lvl * Fg * share;',
    `let knee = luma(sky0) * 1.5 + 0.02;
var rf = wtrNaveFitTame(refl * cr, knee, ${k('tame')}) * ${k('refl')} * mix(${k('tail')}, 1.0, 1.0 - smoothstep(1.8, 3.2, distance(wp.xz, wtrNaveSrc)));
var gl = leafc * lvl * Fg * share;
if (${k('face')} > 0.0) {
  let al = vd * dot(wtrNaveW, vd); let sf = (al + (wtrNaveW - al) * 0.5) * ${k('fbend')} + (sl - wtrNaveW * 0.8) * 0.5;
  var Rf = reflect(-V, normalize(vec3f(-sf.x, 1.0, -sf.y))); Rf.y = max(Rf.y, 0.02);
  let fc2 = wtrNaveFitFace(wp, normalize(Rf), 1.0 + lod * 0.4);
  let fw = fc2.w * saturate(${k('face')}) * head;
  let fl = max(luma(fc2.rgb), 1e-4);
  let fk = clamp(pow(fl / (luma(amb) * 1.2 + 0.05), 0.6), 0.4, 1.6);
  let fcol = wtrNaveFitTame(mix(fc2.rgb, vec3f(fl), 0.25) * fk, knee * 3.0, ${k('tame')} * 0.6);
  rf *= 1.0 - 0.8 * fw; gl = gl * (1.0 - 0.6 * fw) + fcol * fw * max(Fm, 0.16) * ${k('fgain')};
}

let all_ = rf * Fm * mix(1.0, 0.7, saturate(share)) + gl;
let kc = ${k('crest')} * (0.35 + 0.65 * smoothstep(0.0, 0.05, wtrNaveE + wtrNaveFitRing));
let ride = smoothstep(-0.03, 0.04, tilt);
c += all_ * mix(1.0, 0.45 + 1.1 * ride, kc);
hcr = all_ / max(Fm, 0.05);`,
  );
  E.rep(
    'strc = clamp(0.6 + 0.9 * open + 0.4 * (edgeK - 1.0), 0.5, 1.8);',
    `strc = mix(clamp(0.6 + 0.9 * open + 0.4 * (edgeK - 1.0), 0.5, 1.8), clamp(0.75 + 0.5 * open, 0.7, 1.3), saturate(${k('soft')}));`,
  );
  E.rep(
    'let resp = mix(thinN * 0.8, thinF, far);',
    `var resp = mix(thinN * 0.8, thinF, far); var hsrc = sky0 * tint;
if (${k('soft')} > 0.0) {
  let bb = wtrNaveW * 3.0; let Dc = reflect(-V, normalize(vec3f(-bb.x, 1.0, -bb.y)));
  let qc = (wp.xz + Dc.xz * (1.5 / max(Dc.y, 0.2))) * 0.4;
  let cn = tnoise4(qc * 0.5 + 0.13).x * 0.75 + tnoise4(qc.yx * 1.3 + 0.41).y * 0.25;
  let up = saturate(tilt * 20.0); let thr = mix(0.58, 0.42, up);
  let r2 = smoothstep(thr - 0.12, thr + 0.12, cn) * smoothstep(0.05, 0.75, up) * mix(0.6, 1.0, far);
  resp = mix(resp, r2, saturate(${k('soft')}));
  hsrc = mix(hsrc, sky0 * 0.6 + wtrNaveFitTame(hcr, luma(sky0) * 2.0, 1.0) * 0.8, saturate(${k('soft')}));
}`,
  );
  E.rep(
    /c \+= sky0 \* tint (\* vec3f\(0\.97, 1\.0, 1\.05\) \* resp \* strc \* 0\.5 \* gk \* [\d.]+ \* K4);/,
    (_, a) => `c += hsrc ${a} * ${k('sheen')};`,
  );
  E.rep(
    /(c \+= \(sky \* 0\.9 \+ sun \* 0\.02\) \* mir [^;]*);/,
    (_, a) => `${a} * mix(1.0, 0.15 + 1.3 * smoothstep(-0.01, 0.04, -tilt), saturate(${k('mirb')}));`,
  );
  return E.ok ? E.s : src;
}

const LOOK = {
  rings: 1.1,
  reach: 1.2,
  groups: 0.6,
  farw: 1,
  sheen: 0.45,
  soft: 1,
  glaze: 0.55,
  gsoft: 0.5,
  stretch: 2.2,
  elev: 0.2,
  turn: -0.4,
  gbend: 1.5,
  face: 1,
  squeeze: 2.2,
  fgain: 2.4,
  fbend: 0.3,
  tame: 0.8,
  refl: 0.9,
  tail: 1.1,
  mirb: 1,
  swell: 0.5,
  rbend: 0.6,
  crest: 0.6,
};

export function fitOwnPond(m, engine, tune = {}) {
  if (!m.wgsl || engine?.hrFit || +(tune.hfit ?? 1) === 0) return false;
  const want = tune.nave_pondfit ?? (engine?.heir ? 1 : 0);
  if (+want === 0) return false;
  const v = { ...POND_FIT, ...LOOK },
    miss = [];
  const s = fitPond(m.wgsl, NAVE_FRAME, (n) => `(${f4(v[n])})`, miss);
  if (s === m.wgsl) {
    console.warn('nave pond fit skipped: ' + miss[0]);
    return false;
  }
  m.wgsl = s;
  if (engine) engine.wtrNavePondFit = true;
  return true;
}
