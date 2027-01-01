const f4 = (v) => Number(v).toFixed(4);
const v2 = (a) => `vec2f(${f4(a[0])}, ${f4(a[1])})`;

export const POND_FIT = {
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
  ease: 0,
  brk: 0,
  cross: 0,
};
const PN = Object.keys(POND_FIT);
const LIVE0 = 160;

export function editor(src, miss, tag) {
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
const heirFO = ${v2([F.c[0], F.c[2]])}; const heirFX = ${v2(F.ex)}; const heirFZ = ${v2(F.ef)};
var<private> heirRing: f32 = 0.0;
var<private> heirOut: f32 = 0.0;
var<private> heirGap: f32 = 1.0;

fn heirArc(d: vec2f, t: f32, per: f32, lam: f32, seed: f32, fp: f32, vd: vec2f, el: f32, warp: f32, jit: f32) -> vec2f {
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
fn heirRings(p: vec2f, d: vec2f, l: f32, t: f32, fp: f32, vd: vec2f, el: f32, n1: vec4f, n2: vec4f, up: f32) -> vec2f {
  var o = vec2f(0.0); heirRing = 0.0;
  heirOut = smoothstep(0.45, 1.1, l) * (1.0 - smoothstep(2.4, 3.2, l)); heirGap = 1.0;
  if (heirOut > 0.0 && ${k('brk')} > 0.0) {
    let dir = d / l; let q = d - dir * t * 0.18;
    let g1 = tnoise4(q * 0.7 + 0.37); let g2 = tnoise4(q.yx * 1.6 + vec2f(0.61, t * 0.01));
    let gn = g1.x * 0.6 + g1.z * 0.15 + g2.y * 0.25;
    heirGap = mix(1.0, 0.15 + 1.05 * smoothstep(0.42, 0.6, gn), saturate(${k('brk')}) * heirOut);
  }
  let A = ${k('rings')} * wtrNaveKn(0); let rc = ${k('reach')} * wtrNaveKn(1);
  let warp = (n1.x * 0.2 + n2.y * 0.025) * min(l * 1.5, 1.6);
  if (A > 0.0 && l < rc * 2.6) {
    let sp = inverseSqrt(1.0 + l / 0.7) * (1.0 - smoothstep(rc * 1.6, rc * 2.6, l));
    let xo = vec2f(-wtrNaveOut.y, wtrNaveOut.x) * 0.45 * ${k('cross')} * smoothstep(0.1, 0.9, l);
    var w = heirArc(d, t, 1.0, 0.16, 11.0, fp, vd, el, warp, 0.4) * sp * exp(-l / (1.5 * rc));
    w += heirArc(d - xo, t, 0.8, 0.11, 12.0, fp, vd, el, warp + n1.z * 0.08, 0.5) * sp * exp(-l / (1.1 * rc));
    w += heirArc(d + xo * 0.8 + wtrNaveOut * 0.15 * ${k('cross')} * smoothstep(0.1, 0.9, l), t, 0.65, 0.08, 13.0, fp, vd, el, warp * 0.8 + n1.w * 0.07, 0.55) * sp * exp(-l / (0.8 * rc));
    if (l < rc * 1.2) {
      w += heirArc(d, t, 0.5, 0.055, 14.0, fp, vd, el, warp * 0.6, 0.25) * exp(-l / (0.5 * rc)) * 1.2;
    }
    let ez = 1.0 - 0.4 * ${k('ease')} * heirOut;
    o = w * 0.22 * A * smoothstep(0.0, 0.06, l) * ez * mix(1.0, heirGap, 0.5);
    heirRing = 0.1 * A * sp * exp(-l / (1.3 * rc)) * ez;
  }
  let fw = ${k('farw')} * wtrNaveKn(0) * smoothstep(1.4, 3.0, l);
  if (fw > 0.0) {
    let n3 = tnoise4(p * 0.22 + 0.53) - 0.5; let w3 = n1.x * 0.2 + n3.x * 0.6;
    var q = heirArc(d, t, 1.2, 0.17, 15.0, fp, vd, el, w3, 0.9) * exp(-l / 8.0);
    q += heirArc(d, t, 1.0, 0.12, 16.0, fp, vd, el, w3 + n3.y * 0.4, 1.1) * 0.9 * exp(-l / 7.0);
    o += q * 0.08 * fw * mix(1.0, 0.6, smoothstep(0.3, 0.6, up));
  }
  return o;
}

fn heirFace(wp: vec3f, R: vec3f, lod: f32) -> vec4f {
  let rel = wp.xz - heirFO; let o = vec2f(dot(rel, heirFX), dot(rel, heirFZ));
  let rd = vec2f(dot(R.xz, heirFX), dot(R.xz, heirFZ));
  if (rd.y > -0.05) { return vec4f(0.0); }
  let tt = (0.35 - o.y) / rd.y; if (tt <= 0.0) { return vec4f(0.0); }
  let h0 = R.y * tt; let hx = o.x + rd.x * tt;
  let hy = h0 * ${k('squeeze')} + 0.5 * smoothstep(0.0, 0.3, h0) * saturate(${k('squeeze')} - 1.0);
  let w = (1.0 - smoothstep(0.8, 1.6, abs(hx))) * (1.0 - smoothstep(2.8, 4.0, hy)) * smoothstep(0.05, 0.3, -rd.y) * smoothstep(0.0, 0.3, hy);
  if (w <= 0.0) { return vec4f(0.0); }
  let q = vec3f(heirFO.x + heirFX.x * hx + heirFZ.x * 0.35, wp.y + hy, heirFO.y + heirFX.y * hx + heirFZ.y * 0.35);
  let D = normalize(q - wtrNavePC + vec3f(0.0, 0.02, 0.0));
  var col = wtrNaveEnvAt(D, 0, lod).rgb * ambGain();
  let s = toUV(q); let e = min(s.xy, 1.0 - s.xy);
  let on = smoothstep(0.0, 0.08, min(e.x, e.y)) * step(0.1, s.z);
  if (on > 0.0) {
    col = mix(col, min(textureSampleLevel(matTex0, linSamp, s.xy, 1.0 + lod * 0.6).rgb, vec3f(30.0)), on);
  }
  return vec4f(col, w);
}
fn heirTame(c: vec3f, knee: f32, amt: f32) -> vec3f {
  let l = max(luma(c), 1e-5); return c / (1.0 + amt * l / max(knee, 1e-4));
}
`;
}

export function fitPond(src, F, k, miss) {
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
    `o += heirRings(p, d, l, t, fp, vd, el, n1, n2, abs(vc.y) / vl); en = max(en, heirRing);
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
var rf = heirTame(refl * cr, knee, ${k('tame')}) * ${k('refl')} * mix(${k('tail')}, 1.0, 1.0 - smoothstep(1.8, 3.2, distance(wp.xz, wtrNaveSrc)));
var gl = leafc * lvl * Fg * share;
if (${k('face')} > 0.0) {
  let al = vd * dot(wtrNaveW, vd); let sf = (al + (wtrNaveW - al) * 0.5) * ${k('fbend')} + (sl - wtrNaveW * 0.8) * 0.5;
  var Rf = reflect(-V, normalize(vec3f(-sf.x, 1.0, -sf.y))); Rf.y = max(Rf.y, 0.02);
  let fc2 = heirFace(wp, normalize(Rf), 1.0 + lod * 0.4);
  let fw = fc2.w * saturate(${k('face')}) * head;
  let fl = max(luma(fc2.rgb), 1e-4);
  let fk = clamp(pow(fl / (luma(amb) * 1.2 + 0.05), 0.6), 0.4, 1.6);
  let fcol = heirTame(mix(fc2.rgb, vec3f(fl), 0.25) * fk, knee * 3.0, ${k('tame')} * 0.6);
  rf *= 1.0 - 0.8 * fw; gl = gl * (1.0 - 0.6 * fw) + fcol * fw * max(Fm, 0.16) * ${k('fgain')};
}

let all_ = rf * Fm * mix(1.0, 0.7, saturate(share)) + gl;
let kc = ${k('crest')} * (0.35 + 0.65 * smoothstep(0.0, 0.05, wtrNaveE + heirRing)) * (1.0 - 0.4 * ${k('ease')} * heirOut);
let ride = smoothstep(-0.03, 0.04, tilt);
c += all_ * mix(1.0, 0.45 + 1.1 * ride * (0.35 + 0.65 * heirGap), kc);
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
  resp = mix(resp, r2, saturate(${k('soft')})) * (1.0 - 0.45 * ${k('ease')} * heirOut) * heirGap;
  hsrc = mix(hsrc, sky0 * 0.6 + heirTame(hcr, luma(sky0) * 2.0, 1.0) * 0.8, saturate(${k('soft')}));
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

function describeFall(engine) {
  const Fl = engine.naveW?.find((x) => x.n === 'fall');
  if (!Fl?.p.build) return;
  const build = Fl.p.build;
  Fl.p = {
    ...Fl.p,
    async build(ctx) {
      const res = await build.call(this, ctx),
        W = engine.wtrNaveFalls,
        B = W?.B?.[0];
      if (B && B.hw === undefined && Array.isArray(W.lanes)) {
        const L = W.lanes.filter((s) => s.kind === 0 && !s.em);
        if (L.length) {
          const k = 1.15,
            hw = Math.max(0.02, ...L.map((s) => (s.w0 - s.x0) * k)),
            end = Math.max(0.01, ...L.map((s) => (s.w1 - s.x1) * k));
          B.hw = hw;
          B.land = Math.max(0, hw - (hw - end) / 0.8);
        }
      }
      return res;
    },
  };
}

export async function installFit(engine, r, cfg) {
  const t = engine.options?.tune || {};
  describeFall(engine);
  if (!engine.naveW?.length || +(t.hfit ?? 1) === 0) return null;
  const live = +(t.hfitlive ?? 0) > 0;
  const v = { ...POND_FIT, ...cfg.pond, ...{ tame: 0.4, refl: 1.8, tail: 1.4, rbend: 0.45, crest: 0.3 } };
  for (const n in v) if (t['hfit_' + n] !== undefined) v[n] = +t['hfit_' + n];
  const X = (engine.hrFit = { v, miss: [], live, done: [] });
  const { NAVE_FRAME } = await import('../../focus/water/nave/flow.js').catch(() => ({}));
  const useLive = live && r.srfSet;
  X.push = () => {
    if (useLive) PN.forEach((n, i) => r.srfSet(LIVE0 + i, v[n]));
  };
  X.push();
  const kp = (n) => (useLive ? `srfBGet(${LIVE0 + PN.indexOf(n)})` : `(${f4(v[n])})`);
  const part = (n) => engine.naveW.find((x) => x.n === n);
  const P = part('pond');
  if (P?.p.pool && cfg.pond && NAVE_FRAME) {
    const pool = P.p.pool;
    P.p = {
      ...P.p,
      pool(m, info, ctx) {
        const out = pool.call(this, m, info, ctx) || m;
        if (!info.basin && out.wgsl?.includes('fn wtrNaveShade(')) {
          const s = fitPond(out.wgsl, NAVE_FRAME, kp, X.miss);
          if (s !== out.wgsl) {
            out.wgsl = s;
            X.done.push('pond');
          } else engine.loadLog?.push('hrFit skipped: ' + X.miss[0]);
        }
        return out;
      },
    };
  }
  if (X.miss.length) engine.loadLog?.push('hrFit skipped: ' + X.miss[0]);
  return X;
}
