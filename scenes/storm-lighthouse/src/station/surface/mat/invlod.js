import { LAYOUT } from '../../layout.js';
import CFG from '../../../invlod/config.js';
import { OPENINGS, opening, surround } from '../../../invlod/openings.js';
const f = (v) => (+v).toFixed(3);

export default {
  name: 'invlod',
  knobs: { invOn: 1, invDbg: 0, invWet: 1, invWetDark: 0.25, invWetGloss: 1, invCast: 1 },
  build(env) {
    const has = (n) => (env?.prev?.list || []).some((m) => m.name === n);
    const H = has('history'),
      WSH = has('finish');
    const T = LAYOUT.tower || { c: [16, -14], rFoot: 11.3 },
      deck = LAYOUT.mole?.y ?? 6.5;
    const base = T.base ?? 18,
      neck = (T.lampY ?? 60) - 6.6,
      r1 = (T.rTop ?? 6) - 0.6;
    const w = LAYOUT.wind || [0.94, 0.34],
      wl = Math.hypot(w[0], w[1]) || 1;
    const K = Math.min(1.6, CFG.relief ?? 1) * (CFG.params?.tower_k ?? 1),
      B = CFG.bold ? 1 : 0;
    const rOf = (y) => {
      const u = Math.min(1, Math.max(0, (y - base) / (neck - base))),
        hyp = (1 / (1 + 3.4 * u) - 1 / 4.4) / (1 - 1 / 4.4);
      return r1 + (10.8 - r1) * (0.75 * hyp + 0.25 * (1 - u)) + (y <= 35.2 ? 0.5 : 0);
    };
    const CAST = (CFG.parts || ['tower']).includes('tower')
      ? OPENINGS.map((q, i) => {
          if (CFG.cast && !CFG.cast.includes(i)) return '';
          const o = opening(q, T.doorYaw ?? 1.75, LAYOUT.terrace ? LAYOUT.terrace.sill : base + 4),
            S = surround(o, K, B),
            rm = rOf(o.y0 + o.H / 2);
          const a = Math.atan2(Math.sin(o.a), Math.cos(o.a)),
            ro = o.rr + S.ring + S.hood,
            jw = o.hw + S.jamb + S.tooth * 0.5;
          const top = o.sill + o.h + S.ring + S.hood,
            xe = o.door ? ro : Math.sin(o.spread) * ro;
          const body = o.door
            ? `min(invBox(q, vec2f(0.0, ${f(o.ys / 2)}), vec2f(${f(jw)}, ${f(o.ys / 2)})), length(q - vec2f(0.0, ${f(o.cy)})) - ${f(ro)})`
            : `min(min(invBox(q, vec2f(0.0, ${f((o.sill + o.ys) / 2)}), vec2f(${f(jw)}, ${f((o.ys - o.sill) / 2)})), invBox(q, vec2f(0.0, ${f((o.ys + top) / 2)}), vec2f(${f(xe)}, ${f((top - o.ys) / 2)}))), invBox(q, vec2f(0.0, ${f(o.sill - S.sillH / 2)}), vec2f(${f(S.sillW)}, ${f(S.sillH / 2)})))`;
          return `  if (P.y > ${f(o.y0 - 2)} && P.y < ${f(o.y0 + top + 1)}) { var da = ${f(a)} - ang; da = da - 6.2831853 * round(da / 6.2831853); let x = da * ${f(rm)};
    if (abs(x) < ${f(xe + 2)}) { let q = vec2f(x, P.y - ${f(o.y0)}) - off * ${o.door ? '1.3' : '1.0'}; let d = ${body}; sh = max(sh, (1.0 - smoothstep(-0.05, 0.5, d)) * 0.55); } }`;
        }).join('\n')
      : '';
    return {
      wgsl: /* wgsl */ `
var<private> gInvWet: vec4f = vec4f(0.0);
fn invTowerR(y: f32) -> f32 {
  let u = saturate((y - ${f(base)}) / ${f(neck - base)});
  let hyp = (1.0 / (1.0 + 3.4 * u) - 1.0 / 4.4) / (1.0 - 1.0 / 4.4);
  return ${f(r1)} + ${f(10.8 - r1)} * (0.75 * hyp + 0.25 * (1.0 - u)) + select(0.0, 0.5, y <= 35.2) + 1.4 * (1.0 - exp(-max(0.0, ${f(base)} - y) * 0.28));
}
const INV_WIND = vec2f(${f(w[0] / wl)}, ${f(w[1] / wl)});
//
//
fn invBox(q: vec2f, c: vec2f, h: vec2f) -> f32 { let d = abs(q - c) - h; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
fn invCast(P: vec3f, L: vec3f) -> f32 {
  if (su.invOn <= 0.0 || su.invCast <= 0.0 || P.y < 17.0 || P.y > ${f(neck)}) { return 1.0; }
  let dc = P.xz - vec2f(${f(T.c[0])}, ${f(T.c[1])}); let rr = length(dc);
  if (rr > 13.0) { return 1.0; }
  let dz = rr - invTowerR(P.y);
  if (dz > 0.09 || dz < -0.3) { return 1.0; }
  let rad = dc / max(rr, 1e-3); let kh = normalize(L.xz + 1e-4);
  let facing = smoothstep(-0.5, 0.5, dot(rad, kh));
  let k = su.invCast;
  var sh = 0.0;
  //
  if (P.y < 34.75) { sh = (1.0 - smoothstep(0.0, 1.0 + 0.7 * k, 34.75 - P.y)) * 0.5; }
  sh = max(sh, (1.0 - smoothstep(0.3, 2.4, ${f(neck)} - P.y)) * 0.25);
  //
  let ang = atan2(dc.y, dc.x);
  let side = dot(vec2f(rad.y, -rad.x), kh); //
  let off = vec2f(-side * 0.45, -0.55) * k;
${CAST}
  let keep = 1.0 - saturate(sh * min(k, ${B ? '1.6' : '1.3'})) * mix(0.6, 1.0, facing);
  return keep;
}
fn invlod_mat(M0: Mat, I: MatIn) -> Mat {
  gInvWet = vec4f(0.0);
  var M = M0;
  let k = su.invWet * su.invOn;
  if (I.m < 1 || I.m > 3 || su.invOn <= 0.0) { return M; }
  let P = I.P; let N = I.N;
  if (k <= 0.0 || I.P.y > 24.0) { return M; }
  //
  if (gInst) { return M; }
  let shaft = smoothstep(${f((T.rFoot || 11.3) + 1.5)}, ${f((T.rFoot || 11.3) + 0.2)}, distance(P.xz, vec2f(${f(T.c[0])}, ${f(T.c[1])}))) * smoothstep(15.0, 18.0, P.y);
  let A = volNoise(P / vec3f(30.0, 22.0, 30.0) + 0.21);
  let S = volNoise(vec3f(P.x / 12.0, P.y / 70.0, P.z / 12.0) + (A.a - 0.5) * 0.05);
  let S2 = volNoise(vec3f(P.x / 26.0, P.y / 120.0, P.z / 26.0) + 0.61);
  let run = saturate((S.a - 0.5) * 2.5 + (S2.a - 0.5) * 2.5 + 0.5);
  let brk = (A.a - 0.5) * 3.0;
  let wall = 1.0 - smoothstep(0.6, 0.9, N.y);
  let expo = saturate(0.5 - dot(N.xz, INV_WIND) * 0.8);
  ${
    H
      ? 'let hv = gH.valid; let flow = max(gH.flow, gH.lipFlow * (1.0 - smoothstep(2.0, 10.0, gH.drop))) * hv; let pool = gH.pool * hv; let lipK = saturate(gH.bend * 1.5) * hv; let skyO = mix(1.0, gH.sky, hv);'
      : 'let flow = 0.0; let pool = 0.0; let lipK = 0.0; let skyO = 1.0;'
  }
  let st = vec2f(0.0);
  let wash = ${WSH ? 'saturate(finish_wash(P.xz + N.xz * 0.8).x)' : '0.0'};
  //
  let Y = P.y - brk * 1.5 - (run - 0.5) * 3.0 * wall - expo * 2.0 - flow * 3.0 - st.y * 5.0;
  let under = smoothstep(-0.5, -0.1, N.y);
  let shelter = mix(0.6, 1.0, smoothstep(0.2, 0.7, skyO));
  let soak = (1.0 - smoothstep(${f(deck + 1.5)}, ${f(deck + 6.0)}, Y));
  let damp = (1.0 - smoothstep(${f(deck + 6.0)}, ${f(deck + 15.0)}, Y)) * 0.45;
  let wet = max(max(soak, damp), wash) * under * shelter * (1.0 - shaft);
  let wk = saturate(wet * min(k, 1.0)) * saturate(su.wet * 1.5);
  let over = max(k, 1.0);
  if (wk <= 0.001) { return M; }
  //
  let porous = select(select(1.0, 0.85, I.m == 2), 0.75, I.m == 3);
  let dk = clamp(wk * su.invWetDark * porous * over, 0.0, 1.6) * (1.0 - 0.6 * M.mirror);
  M.alb = sat3(M.alb, 1.0 + 0.35 * min(dk, 1.2));
  //
  let shoulder = smoothstep(0.25, 0.6, N.y) * (1.0 - smoothstep(0.85, 0.98, N.y));
  let open = (1.0 - 0.6 * saturate(I.cav * 1.5)) * select(1.0, 0.4, I.m == 3);
  let fresh = max(st.x, wash);
  let drain = max(smoothstep(0.55, 0.95, run) * 0.8, smoothstep(0.45, 0.85, flow) * 0.7);
  let onWall = 0.25 * drain + 0.8 * shoulder * (0.5 + 0.7 * smoothstep(0.3, 0.8, run));
  let onDeck = 0.0;
  let film = clamp(wk * mix(onDeck, onWall, wall) * open * su.invWetGloss * over, 0.0, 1.6);
  //
  M.nc = normalize(mix(M.nc, N, 0.6 * min(film, 1.0)));
  gInvWet = vec4f(dk, film * (1.0 - M.mirror), wall, shoulder);
  return M;
}
//
//
//
fn invWetLight(P: vec3f, N: vec3f, Nc: vec3f, V: vec3f, ao: f32, lit: vec3f, fp: f32) -> vec4f {
  let n = normalize(mix(N, Nc, 0.35));
  let R = reflect(-V, n);
  let nv = saturate(dot(n, V));
  let fre = 0.03 + 0.97 * pow(1.0 - nv, 4.0);
  let up = smoothstep(-0.1, 0.3, R.y);
  let sky = min(envSky(normalize(vec3f(R.x, max(R.y, 0.06), R.z)), 0.2), vec3f(1.5));
  let lobe = pow(saturate(dot(R, skyLobe())), 5.0) + 0.7 * pow(saturate(dot(R, skyLobe2())), 5.0);
  let wall = gInvWet.z; let sh = gInvWet.w;
  let fade = 1.0 - 0.5 * smoothstep(0.12, 0.3, fp);
  let base = max(luminance(lit), 0.03);
  let tintS = mix(vec3f(1.0), sky / max(luminance(sky), 0.03), 0.6);
  //
  let cw = tintS * base * (0.4 + 1.9 * fre + 1.8 * lobe) * (0.5 + 0.8 * up) * (1.0 + 0.5 * sh);
  let cd = sky * fre * up * 0.5 * su.refl + tintS * base * lobe * 0.8;
  var c = mix(cd, cw, wall) * gInvWet.y * ao * fade;
  c = c / (1.0 + luminance(c) / 0.3);
  return vec4f(c, clamp(1.0 - mix(0.45, 0.45, wall) * gInvWet.x, 0.42, 1.0));
}
fn invClay(N: vec3f, ao: f32) -> vec3f {
  let L = normalize(vec3f(-0.55, 0.7, 0.45));
  let k = 0.10 + 0.22 * saturate(N.y * 0.5 + 0.5) + 0.75 * saturate(dot(N, L) * 0.8 + 0.2);
  return vec3f(0.32 * k * mix(0.35, 1.0, ao));
}
`,
    };
  },
};
