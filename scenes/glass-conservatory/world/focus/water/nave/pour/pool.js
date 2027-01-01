import { NAVE_FRAME as F } from '../flow.js';
import { POUR_TAKE as T } from './take.js';

const Q = Math.min(1.3, Math.max(0.6, Math.sqrt((T.flowLps || 35) / 35)));
const f = (v) => (+v).toFixed(4),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;

const HELP = /* wgsl */ `
fn pourAdv(q: vec2f, vel: vec2f, t: f32, per: f32, sc: f32, o: f32) -> vec4f {
  let ph = t / per + o; let pb = ph + 0.5; let ia = floor(ph); let ib = floor(pb); let a = ph - ia; let b = pb - ib;
  let ja = vec2f(fract(ia * 0.618), fract(ia * 0.377)); let jb = vec2f(fract(ib * 0.291), fract(ib * 0.733)) + 0.5;
  let A = tnoise4((q - vel * (a - 0.5) * per) * sc + ja); let B = tnoise4((q - vel * (b - 0.5) * per) * sc + jb);
  let w = abs(a * 2.0 - 1.0);
  return (mix(A, B, w) - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn pourCell(p: vec2f) -> vec2f {
  let i = floor(p); let fq = p - i; var d1 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let h = hash22(i + g); let r = g + 0.15 + h * 0.7 - fq;
      let dd = dot(r, r) / (0.06 + 0.22 * fract(h.x * 5.7 + h.y));
      if (dd < d1) { d1 = dd; id = fract(h.y * 17.13 + h.x * 3.7); } } }
  return vec2f(sqrt(d1), id);
}
`;

const POND = /* wgsl */ `
fn pourSurf(q: vec2f, s: f32) -> vec4f {
  let c = clamp((q / 0.8 + 0.5) * 80.0, vec2f(0.5), vec2f(79.5));
  return textureSampleLevel(fxImp, linSamp, vec3f(c / vec2f(136.0, 80.0), (s + 0.5) / 12.0), 0.0);
}
fn pourBoil(q: vec2f, t: f32, a: f32) -> f32 { return 0.5; }
fn pourSlope(p: vec2f, s: vec2f) -> vec2f {
  if (M.p[2].z <= 0.0) { return s; }
  let q = impLoc(p - M.p[0].xy, M.p[2].xy); let r = length(q);
  if (r > 0.4) { return s; }
  let near = 1.0 - smoothstep(0.2, 0.39, r);
  let w = impWld((pourSurf(q, 0.0).rg * 255.0 - 128.0) / 127.0, M.p[2].xy) * near;
  POUR_RIDE
  return s * mix(1.0, 0.7, near) + w;
}

fn pourFroth(q: vec2f, t: f32, px: f32, sv: vec2f) -> f32 {
  let r = length(q); if (r > 0.4) { return 0.0; }
  let fl = (pourSurf(q, 1.0).rg * 255.0 - 128.0) / 127.0 * 0.6 + q / (r + 0.05) * 0.3;
  let L0 = pourAdv(q, fl, t, 0.3, 7.0, 0.13);
  let L1 = pourAdv(q.yx, fl.yx, t, 0.4, 14.0, 0.61);
  let s0 = pourSurf(q + L0.xy * 0.04, 0.0);
  let afar = smoothstep(0.0012, 0.0034, px);
  let qe = q * vec2f(0.75, 1.25); let re2 = dot(qe, qe);
  let boil = impBoil(qe + L0.xy * 0.03, t, afar);
  let src = s0.b * 0.9 + (sv.x * 0.9 + sv.y * 1.8) * 0.4;
  let raft = (boil * 1.5 * saturate(0.3 + src * 2.0) + src * 0.55) * M.p[3].z * (1.0 + 0.4 * afar) * exp(-re2 / (0.02 + 0.008 * afar));
  if (raft < 0.02) { return 0.0; }
  let clump = smoothstep(-0.1, 0.15, L0.w * 0.6 + L1.z * 0.4);
  let Lq = max(raft * (0.1 + 0.3 * afar + (2.2 - 0.1 * afar) * clump) - 0.1, 0.0) * 22.0;
  var fo = saturate(1.0 - 2.77 / (Lq + 3.54) * 1.278);
  let near = smoothstep(0.006, 0.002, px);
  if (fo > 0.01 && near > 0.0) {
    let FP = 0.35; let ph = t / FP; let ia = floor(ph); let ib = floor(ph + 0.5); let a = ph - ia;
    let b = fract(ph + 0.5);
    let CS = mix(200.0, 110.0, afar);
    let ca = pourCell((q - fl * (a - 0.5) * FP) * CS + ia * 11.0);
    let cb = pourCell((q - fl * (b - 0.5) * FP).yx * CS * 1.1 + ib * 13.0);
    let th = fo * 1.2;
    let ea = smoothstep(1.1, 0.6, ca.x) * (0.6 + 0.4 * smoothstep(0.2, 0.9, ca.x)) * smoothstep(ca.y, ca.y + 0.2, th);
    let eb = smoothstep(1.1, 0.6, cb.x) * (0.6 + 0.4 * smoothstep(0.2, 0.9, cb.x)) * smoothstep(cb.y, cb.y + 0.2, th);
    fo = mix(fo, mix(ea, eb, smoothstep(0.2, 0.8, abs(a * 2.0 - 1.0))) * 0.9 + fo * 0.4, near * 0.85);
  }
  return saturate(fo) * (1.0 - smoothstep(0.3, 0.39, r));
}
`;

function pourRipples(s) {
  const up = (re, k) => {
    s = s.replace(re, (_, a, v, b) => a + f(v * k) + b);
  };
  const amp = 1 + 0.1 * Q,
    reach = 1 + 0.3 * Q,
    lam = 1 + 0.2 * Q;
  up(/(let rc = )([0-9.]+)( \* wtrNaveKn\(1\);)/, reach);
  up(/(let A = )([0-9.]+)( \* wtrNaveKn\(0\);)/, amp);
  up(/(let cz = exp\(-l \* l \/ \()([0-9.]+)( \* S \* S\)\)?;)/, 1 + 1.0 * Q);
  up(/(wtrNaveGroups\(pw, t, 0\.55 \* S, )([0-9.]+)( \*)/, lam);
  s = s.replace(/(\* mid \* 1\.3)( \* \(?([0-9.]+)\)?)?/, (_, a, b, v) =>
    b ? `${a} * (${f(Math.max(+v, 1.1))})` : `${a} * 1.2`,
  );
  s = s.replace(
    /(let A = \(?)([0-9.]+)(\)? \* wtrNaveKn\(0\); let rc = \(?)([0-9.]+)(\)?)/,
    (_, a, v, b, w, c) => `${a}${f(v * amp)}${b}${f(w * reach)}${c}`,
  );
  s = s.replace(
    /((?:heir|wtrNaveFit)Arc\(d[^;]*?, t, [0-9.]+, )([0-9.]+)(, 1[1-4](?:\.0)?, fp, vd, el, )([^,]+)(, )([0-9.]+)\)/g,
    (_, a, l, b, w, c, j) => `${a}${f(l * lam)}${b}(${w}) * 1.5 + pourWarp${c}${f(+j + 0.35)})`,
  );
  s = s.replace(
    /(let warp = \(n1\.x \* 0\.2 \+ n2\.y \* 0\.025\) \* min\(l \* 1\.5, 1\.6\);)/,
    '$1 let pourWarp = ((tnoise(d * 1.2 + 0.3) - 0.5) * 0.28 + (tnoise(d.yx * 2.8 + 0.7) - 0.5) * 0.07) * smoothstep(0.05, 0.5, l);',
  );
  s = s.replace('heirOut = smoothstep(0.45, 1.1, l)', 'heirOut = smoothstep(0.1, 0.5, l)');
  s = s.replace('let span = mix(0.7, 0.0, fract(h.x * 7.31));', 'let span = mix(0.85, 0.3, fract(h.x * 7.31));');
  s = s.replace('0.45 * (1.0 - smoothstep(0.1, 0.4, r0))', '0.15 * (1.0 - smoothstep(0.1, 0.35, r0))');
  s = s.replace('tnoise(dir * (0.45 + 0.45 * r0) + h2.yx * 4.0)', 'tnoise(dir * (0.9 + 0.5 * r0) + h2.yx * 4.0)');
  s = s.replace('* 0.45 * (0.8000) * smoothstep(0.1, 0.9, l);', '* 0.55 * smoothstep(0.0, 0.6, l);');
  s = s.replace('* ez * mix(1.0, heirGap, 0.5);', '* ez * heirGap;');
  s = s.replace('let rag = 0.15 + 1.4 * smoothstep(0.38, 0.62,', 'let rag = 0.05 + 1.6 * smoothstep(0.42, 0.62,');
  s = s.replace(/(let ez = 1\.0 - 0\.4 \* )(\(?[0-9.]+\)?)/, '$1$2 * 0.5');
  return s;
}

export function pourPool(m, info, K, P) {
  let s = m?.wgsl;
  if (!s || !s.includes('fn materialSurface(')) return m;
  const ea = 'let ea = smoothstep(0.0, 0.03, th0);';
  if (!info.basin) {
    if (!m.impact || !s.includes('impSlope(p, ')) return m;
    const ride = s.includes('var<private> wtrNaveW') ? 'wtrNaveW += w * 0.6;' : '';
    const re = /\/\/ froth: rafts where coarse bubbles surface[\s\S]*?impFroth = saturate\(fo\);/;
    if (!re.test(s)) return m;
    s = s.replace(
      re,
      () => `let sv = 0.5 * impVol(vec3f(q.x, 0.02, q.y), box) + 0.4 * impVol(vec3f(q.x, 0.05, q.y), box);
  impFroth = pourFroth(q, t, pxm, sv);`,
    );
    s = s.replace(
      'if (dot(q, q) > box.x * box.x * 0.36 + 0.02)',
      'if (dot(q, q) > max(box.x * box.x * 0.36 + 0.02, 0.16))',
    );
    s = s.split('impSlope(p, ').join('pourSlope(p, ');
    s = s.replace(
      'fn impSlope(',
      () =>
        HELP +
        POND.replace('POUR_RIDE', ride).replace('impBoil(', s.includes('fn impBoil(') ? 'impBoil(' : 'pourBoil(') +
        'fn impSlope(',
    );
    s = s.replace(/c = wtrFroth\(c, si\.wp, t, amb, sun, si\.v\);/, () =>
      s.includes('fn wtrDrip(')
        ? 'c = wtrDrip(wtrSheen(c, si.wp, amb, si.v, toUV(si.wp).xy), si.wp, t, amb, si.v);'
        : 'c = wtrSheen(c, si.wp, amb, si.v, toUV(si.wp).xy);',
    );
    s = pourRipples(s);
    m.wgsl = s;
    m.noMerge = true;
    return m;
  }
  if (info.name !== 'ground-bowl' || !s.includes(ea)) return m;
  const h = P.spout.to,
    o = F.ef;
  m.params[0] = h[0];
  m.params[1] = h[2];
  const code =
    K.wgsl +
    HELP +
    /* wgsl */ `
fn pourBowl(c0: vec3f, wp: vec3f, t: f32, amb: vec3f, sun: vec3f) -> vec3f {
  let d = wp.xz - ${v2([h[0], h[2]])}; let l = length(d) + 1e-4; if (l > 0.6) { return c0; }
  let K = saturate(srfNavePourK()) * max(1.0 + srfNavePourD(5), 0.0);
  let dir = d / l; let fwd = dot(dir, ${v2(o)});
  let n = pourAdv(d, dir * 0.35 / (1.0 + l * 4.0), t, 0.6, 6.0, 0.3);
  let dens = exp(-l / (${f(0.12 * Math.min(1.2, Q))} * (0.8 + 0.9 * max(fwd, 0.0)))) * 1.6;
  let cov = smoothstep(0.4, 1.0, dens + n.x * 1.6 * saturate(dens * 2.5)) * (1.0 - smoothstep(0.4, 0.6, l));
  let sl = sun * F.sunDir.y / PI * 0.14;
  let li = (amb * 0.95 + sl / (1.0 + luma(sl) / (luma(amb) * 5.0 + 0.5))) * vec3f(0.5, 0.52, 0.52);
  let lc = li / (1.0 + luma(li) * 0.08);
  let c = mix(c0, lc * vec3f(0.5, 0.58, 0.58), saturate(exp(-l / 0.14) * 0.4 * K));
  return mix(c, lc, saturate(cov * 0.55 * K));
}
`;
  s = s.replace('c = wtrFroth(c, si.wp, t, amb, sun, si.v);', 'c = wtrSheen(c, si.wp, amb, si.v, toUV(si.wp).xy);');
  m.wgsl = s
    .replace('fn materialSurface(', () => code + 'fn materialSurface(')
    .replace(ea, () => 'c = pourBowl(c, si.wp, t, amb, sun);\n  ' + ea);
  m.noMerge = true;
  return m;
}
