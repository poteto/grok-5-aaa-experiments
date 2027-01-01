import { WD } from './wing-detail.js';
const gwA = 'var so = shadeSurface(w, m, clipMotion(i.c0, i.c1));';
const gwS_ = () =>
  WD.post.includes(gwA) && /let wdFs/.test(WD.sample) && /let wdO/.test(WD.normal) ? globalThis.__geoWingsShade : null;
const gw_ = (k) => gwS_()?.[k] || '';
const gwPost = () => (gwS_() ? WD.post.replace(gwA, () => gw_('post') + gwA + gw_('out')) : WD.post);
const MEMB_FS_ = () => /* wgsl */ `${WD.head}${gw_('head')}

const c_wDORSAL = vec3f(0.046, 0.040, 0.036);
const c_wVENTRAL = vec3f(0.062, 0.050, 0.044);
const c_wTHIN = vec3f(0.070, 0.056, 0.048);
const c_wMARK = vec3f(0.034, 0.029, 0.027);
const c_wTINT = vec3f(1.0, 0.46, 0.24);
const c_wSLANT = vec3f(1.0, 0.50, 0.36);

const c_wALBEDO = 1.0;
const c_wSUN = 0.55;
const c_wTRANS = 1.0;
const c_wNORMAL = 0.8;
const c_wTHICK = 1.0;
const c_wSAT = 0.68;
const c_wMARKS = 0.8;
const c_wWRINKLE = 0.6;
const c_wSHEEN = 0.6;
const c_wFORM = 0.8;
const c_wCAVITY = 1.0;
const c_wFOLD_ALB = 1.3;
const c_wVEINS = 1.2;
const c_wLAVA = 0.6;
const c_wSLACK = 1.0;
const c_wLIT = 1.0;
// ----------------

fn c_wl(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn c_wdir(a: vec3f) -> vec3f { return a * inverseSqrt(max(dot(a, a), 1e-30)); }

@fragment fn fs(i: c_MO) -> SurfaceOut {
  let V = normalize(F.eye.xyz - i.p); let dist = length(i.p - F.eye.xyz); let fp = dist * F.prm.y;
  var g = normalize(i.n); var under = dot(g, V) < 0.0; if (under) { g = -g; }
  let dx = dpdx(i.p); let dy = dpdy(i.p); let ux = dpdx(i.s0.xy); let uy = dpdy(i.s0.xy);
  let qu = vec2f(dpdx(i.s0.w), dpdy(i.s0.w)); let qv = vec2f(dpdx(i.s1.x), dpdy(i.s1.x));
  let side = i32(i.s0.z + 0.5);
  let dim = vec2f(textureDimensions(c_tis));
  let lod = log2(max(max(length(ux * dim), length(uy * dim)), 1.0));
  let gx = ux * 0.8; let gy = uy * 0.8;
  let t0 = textureSampleGrad(c_tis, skinSampClamp, i.s0.xy, side, gx, gy);
  let t1 = textureSampleGrad(c_tis, skinSampClamp, i.s0.xy, side + 2, gx, gy);
  let t2 = textureSampleGrad(c_tis, skinSampClamp, i.s0.xy, side + 4, gx, gy);
  let hem = i.s1.z < -0.5;
  if (!hem && t0.a < 0.5 * (1.0 - smoothstep(3.2, 5.2, lod))) { discard; }${WD.sample}

  let turn = ux.x * uy.y - ux.y * uy.x;
  if (i.s1.y > 3.5 && abs(turn) > 1e-14) { under = (turn < 0.0) == (side == 1); }

  let px = cross(dy, g); let py = cross(g, dx); let sg = select(1.0, -1.0, dot(cross(dx, dy), g) < 0.0);
  let t0a = sg * (px * ux.x + py * uy.x) * 18.0; let b0a = sg * (px * ux.y + py * uy.y) * 11.0;
  let im = inverseSqrt(max(max(dot(t0a, t0a), dot(b0a, b0a)), 1e-30));

  let T = mix(t0a * im, c_wdir(t0a), 0.5 * c_u.ch.y); let B = mix(b0a * im, c_wdir(b0a), 0.5 * c_u.ch.y);

  let slack = clamp(i.ex.x, 0.0, 1.0); let cav = clamp(i.ex.y, 0.0, 1.0);
  let fold = smoothstep(0.1, 0.95, c_u.ch.y);
  let flip = select(1.0, -1.0, under);

  let far = 1.0 + 0.25 * clamp(lod - 1.0, 0.0, 4.0);
  let tn = (t1.xy - 0.502) * 2.0 * flip;
  let wn = (t2.xy - 0.502) * 2.0 * flip;

  let loose = c_wSLACK * smoothstep(0.1, 0.7, slack) * select(1.0, 0.0, i.s1.y > 3.5);
  let gath = clamp(max(fold, 0.6 * loose) * c_wWRINKLE, 0.0, 1.5);

  let aniso = min(dot(t0a, t0a), dot(b0a, b0a)) * im * im; let sq = mix(smoothstep(0.02, 0.3, aniso), 1.0, fold);
  let k = 0.95 * c_wNORMAL * far * mix(1.0, 0.25, fold) * (0.4 + 0.6 * sq);

  let Tu = c_wdir(sg * (px * qu.x + py * qu.y)); let Tv = c_wdir(sg * (px * qv.x + py * qv.y));
  let env = smoothstep(0.15, 0.6, i.s1.x) * select(1.0, 0.0, i.s1.y > 3.5) * mix(1.0, 0.8, fold);

  let ph = fract(i.s1.y * 0.618 + i.s0.z * 0.37 + 0.21) - 0.5;
  let pu2 = i.s0.w * 2.0 - 1.0;
  let bow = 1.0 - pow(abs(pu2), 3.0);
  let sag = (Tu * (pu2 * 0.5 + ph * 0.5) + Tv * (i.s1.x - 0.6 - ph * 0.4) * 0.7) * bow * env * c_wFORM * mix(1.0, 0.3, fold) * select(1.0, -1.0, under) * select(1.0, 0.7, i.s1.y > 2.5);
  var dn = sag + (T * tn.x + B * tn.y) * k + (T * wn.x + B * wn.y) * (mix(0.9, 0.4, fold) * c_wNORMAL * gath * far);

  let plc = i.s0.w * mix(4.0, 3.0, smoothstep(0.1, 0.7, t0.r) * 0.5) * select(1.0, 1.6, i.s1.y > 2.5) + 0.5 * c_vn(vec3f(i.s0.w * 2.0, i.s1.x * 1.5, i.s1.y * 7.0 + i.s0.z)) + i.s1.y * 1.3;
  let plA = 0.5 * gath * (1.0 - 0.75 * fold) * smoothstep(0.05, 0.3, i.s1.x) * select(1.0, 0.0, i.s1.y > 3.5) * (0.5 + 0.8 * c_vn(vec3f(i.s1.x * 3.0, plc * 0.7, 3.0)));
  let plw = sin(plc * 6.2832); let plc2 = cos(plc * 6.2832);
  dn += Tu * plc2 * 0.6 * min(plA, 1.2) * flip;

  let fc3 = plc * 3.3 + 1.5 * c_vn(vec3f(i.s0.w * 6.0, i.s1.x * 5.0, 8.0));
  let fA = min(plA, 1.0) * (1.0 - smoothstep(0.02, 0.06, fp)) * smoothstep(0.3, 0.7, c_vn(vec3f(fc3 * 0.5, i.s1.x * 6.0, 2.0)));
  dn += Tu * cos(fc3 * 6.2832) * 0.3 * fA * flip;

  let gfold = smoothstep(0.6, 1.0, fold) * select(1.0, 0.0, i.s1.y > 3.5);
  var gcr = 0.0;
  if (gfold > 0.0) {
    let gs = i.s1.y * 5.3 + i.s0.z * 2.1;
    let gp = vec2f(i.s0.w * 1.5, i.s1.x * 5.0);
    let wq0 = c_vn(vec3f(gp, gs)) - 0.5;
    let cc = i.s0.w * 3.0 + i.s1.x * 0.8 + wq0 * 0.7;
    let ca = gfold * smoothstep(0.25, 0.7, c_vn(vec3f(gp * 1.3, gs + 3.0))) * smoothstep(0.1, 0.35, i.s1.x) * (1.0 - smoothstep(0.1, 0.25, fp));
    let cf = fract(cc); let cs = (cf - 0.5) * 2.0;
    dn += Tu * (-cs * abs(cs)) * 0.4 * ca;
    gcr = (1.0 - smoothstep(0.0, 0.15, min(cf, 1.0 - cf))) * ca;
  }
  dn /= max(1.0, length(dn) / 0.9);${WD.normal}
  if (hem) { dn = vec3f(0); }
${gw_('normal')}  let n = normalize(g + dn);

  let th = select(t0.r, max(t0.r, 0.8), hem);

  let vw = textureSampleLevel(c_tis, skinSampClamp, i.s0.xy, side, max(lod, 1.0) + 0.6).g;

  let inner = i.s1.y > 2.5;
  let bc = select(i.s1.x * 11.0 + 0.8 * i.s0.w, i.s0.w * 13.0 + 0.6 * i.s1.x, inner) + i.s1.y * 3.7 + i.s0.z * 5.1;
  let bw = bc + 0.9 * c_vn(vec3f(i.s0.xy * vec2f(14.0, 9.0), 2.0));
  let bf = abs(fract(bw) - 0.5) * 2.0; let bwid = clamp(fp * 3.0, 0.12, 0.5);
  let band = 0.2 * (1.0 - smoothstep(0.0, bwid + 0.15, 1.0 - bf)) * smoothstep(0.3, 0.6, c_vn(vec3f(floor(bw) * 1.7, (i.s0.w + i.s1.x) * 3.0, 4.0))) * smoothstep(0.12, 0.4, i.s1.x) * select(0.6, 1.0, inner) * select(1.0, 0.0, i.s1.y > 3.5) * (1.0 - smoothstep(0.08, 0.2, fp));

  let wm = i.s0.xy * vec2f(18.0, 11.0);
  let vis1 = 1.0 - smoothstep(0.05, 0.12, fp); let vis2 = 1.0 - smoothstep(0.025, 0.06, fp);

  let fc = bc * 2.6 + 1.2 * c_vn(vec3f(wm * 0.7, 7.0));
  let fw = clamp(fp / 0.45 * 2.5, 0.12, 0.6);
  let fib = 0.15 * (1.0 - smoothstep(fw * 0.3, fw + 0.15, abs(fract(fc) - 0.5) * 2.0)) * (0.3 + 0.7 * smoothstep(0.3, 0.7, c_vn(vec3f(floor(fc) * 2.3, (i.s0.w + i.s1.x) * 5.0, 9.0)))) * vis1 * select(1.0, 0.0, hem) * min(1.0, 0.35 / fw);
  let wq = wm * 1.1 + vec2f(c_vn(vec3f(wm * 1.7, 1.0)), c_vn(vec3f(wm * 1.7, 3.0))) * 0.9;
  let r1 = abs(c_vn(vec3f(wq, 11.0)) - 0.5); let r2 = abs(c_vn(vec3f(wq * 2.1, 13.0)) - 0.5);
  let nw = clamp(fp * 1.1, 0.018, 0.06);
  let net = max((1.0 - smoothstep(nw * 0.4, nw, r1)) * 0.85 * vis1, (1.0 - smoothstep(nw * 0.8, nw * 1.8, r2)) * 0.6 * vis2) * smoothstep(0.4, 0.6, c_vn(vec3f(wm * 0.45, 5.0))) * select(1.0, 0.0, hem);
  let vein = clamp(max(max((t0.g - 0.08) * 1.2, (vw - 0.1) * 1.4) * c_wVEINS, net * 0.2), 0.0, 1.0) * wdOld;
  let mark = t0.b; let gloss = t1.z; let scar = t1.w;
  let rel = (t2.z - 0.5) * 2.0 * (0.5 + 0.5 * sq); let cre = (t2.w - 0.5) * 2.0;
  let thick = max(th * c_wTHICK, 0.0) * (1.0 + 0.15 * loose);
  let lead = i.s1.y > 3.5;

  let tint = normalize(max(c_wTINT, vec3f(1e-3)));
  let td = max(thick - 0.12, 0.0);
  let amt = 1.15 * exp(-4.6 * td) * (1.0 - smoothstep(0.65, 1.0, thick));

  let cw = max(mix(0.10, 0.05, i.s1.x), fp * 0.5);
  let core = select(0.7 * (1.0 - smoothstep(cw * 0.6, cw + max(0.12, fp * 1.5), i.s1.z)), 0.0, hem || lead);
  let fine = 1.0 - smoothstep(2.0, 4.5, lod);
  let filt = pow(max(tint / max(max(tint.r, tint.g), tint.b), vec3f(0.05)), vec3f(0.9 * td));

  let nn0 = abs(dot(n, V)) * 0.5 + abs(dot(g, V)) * 0.5;
  let face = smoothstep(0.3, 0.85, nn0);
  let hue = mix(normalize(max(c_wSLANT, vec3f(1e-3))), tint, face);

  let path = (0.6 + 2.4 * td) / mix(0.7, 1.0, nn0);
  let mel = vec3f(0.62, 0.95, 1.35) * (0.7 + 1.3 * mark);
  let absorb = exp(-(mel * path + vec3f(0.12, 0.55, 0.75) * path * 0.8 + vec3f(0.9, 2.4, 2.6) * vein + vec3f(0.35, 0.5, 0.6) * band));
  var tr = mix(hue * filt * amt * mix(0.42, 1.05, face) * (1.0 - 0.7 * vein), absorb * 0.75 * (1.0 - smoothstep(0.6, 1.0, thick)), 0.75) * (1.0 - 0.95 * core) * (1.0 - 0.25 * scar) * (1.0 - 0.3 * mark);
  tr *= clamp(1.0 - 0.35 * rel * fine, 0.6, 1.3) * (1.1 - 0.5 * fib);

  tr *= select(mix(0.9, 1.05, bow) * (1.0 + 0.2 * ph), 0.8, lead);
${WD.trans}  tr = max(mix(vec3f(c_wl(tr)), tr, c_wSAT), vec3f(0));

  tr = tr * (1.0 - 0.2 * select(slack, 0.0, lead)) * (1.0 - 0.85 * smoothstep(0.35, 1.0, fold)) * (1.0 - 0.6 * cav);

  let vk = c_wl(c_wVENTRAL) / max(c_wl(c_wDORSAL), 1e-4);
  let hide = select(c_wDORSAL, c_wVENTRAL, under);
  let lift = clamp(c_wl(c_wTHIN) / max(c_wl(c_wDORSAL), 1e-4), 0.5, 2.0);
  let thinC = select(c_wTHIN, mix(c_wVENTRAL * lift, c_wTHIN * vk, 0.6), under);
  let markC = select(c_wMARK, c_wMARK * vk, under);
  let thin = 1.0 - smoothstep(0.1, 0.6, th);
  var alb = mix(hide, thinC, thin * 0.8);
  let spar = core;
  let mk = clamp(max(mark, max(0.5 * spar, 0.25 * smoothstep(0.3, 0.8, th))) * c_wMARKS, 0.0, 1.0);
  alb *= pow(clamp(markC / max(alb, vec3f(1e-4)), vec3f(0.05), vec3f(4.0)), vec3f(mk));
  alb *= (1.0 - select(0.3, 0.35, under) * vein) * (1.06 - 0.3 * fib);
  alb = mix(alb, mix(thinC, vec3f(c_wl(thinC)), 0.5) * 1.2, scar * 0.3);
  alb *= clamp(1.0 + 0.4 * c_wCAVITY * rel * (1.0 - 0.7 * fold), 0.7, 1.25);
  alb *= 1.0 - 0.06 * loose * (1.0 - fold);

  let deep = clamp(max(-cre, 0.0) * 1.8 * gath, 0.0, 1.0);

  let edgeD = select(min(i.s0.w, 1.0 - i.s0.w), 1.0 - i.s0.w, i.s1.y > 2.5);
  let rib = select(1.0 - smoothstep(0.04, 0.28, edgeD), 0.0, lead || hem);

  let chan = select(mix(0.5, 1.4, smoothstep(0.15, 0.7, i.s0.w)), mix(0.7, 1.1, smoothstep(0.0, 0.25, 1.0 - i.s0.w)), i.s1.y > 2.5);
  let gq = vec3f(i.s0.w * 2.0 + i.s1.y * 3.1, i.s1.x * 8.0, i.s0.z * 4.0);
  let grain = c_vn(gq) * 0.55 + c_vn(gq * 3.1) * 0.3 + c_vn(gq * 9.0) * 0.15;
  let leather = mix(vec3f(0.1, 0.056, 0.036), vec3f(0.04, 0.03, 0.026), clamp(0.05 + 0.2 * mark + 0.05 * deep, 0.0, 0.5)) * c_wFOLD_ALB
    * (0.85 + 0.3 * grain) * (0.95 + 0.2 * ph) * (1.0 - 0.5 * rib) * select(chan, 1.0, lead || hem) * (1.0 - 0.18 * vein) * (1.0 - 0.2 * gcr);
  alb = mix(alb, leather, smoothstep(0.3, 1.0, fold));
  alb *= clamp(1.0 + mix(0.15, 0.2, fold) * cre * gath * c_wCAVITY + 0.35 * plw * min(plA, 1.0) + 0.2 * sin(fc3 * 6.2832) * fA, 0.55, 1.4) * (1.0 - mix(0.2, 0.55, fold) * cav);

${WD.albedo}
  let nn = max(dot(n, V), 0.0);
  let sheen = c_wSHEEN * mix(0.6, 1.3, gloss) * (1.0 - 0.4 * mk) * (1.0 - 0.5 * vein) * mix(0.9, 0.4, fold);
  let R = reflect(-V, n);
  let lobe = smoothstep(1.0, 0.55, nn) * (0.35 + 0.65 * smoothstep(-0.3, 0.5, R.y));

  var w = surfacePoint(i.p, g, 3.0, SURFACE_CREATURE);
  w.fp = fp; w.px = i.pos.xy;
  var m = defaultMaterial(n);
  m.albedo = alb * c_wALBEDO;
  m.occ = clamp((1.0 - 0.3 * max(-plw, 0.0) * min(plA, 1.0)) * (1.0 - 0.7 * cav) * (1.0 - 0.22 * deep * (1.0 - 0.5 * fold)) * (1.0 - 0.2 * gcr) * (1.0 - 0.15 * (1.0 - 0.7 * fold) * max(-rel, 0.0)) * (1.0 - 0.05 * loose * (1.0 - fold)), 0.15, 1.0);
  m.sunOcc = c_wSUN * (1.0 - 0.3 * fold) * (1.0 - 0.7 * cav * fold) * (1.0 - 0.4 * rib * fold) * (1.0 - 0.15 * deep * fold) * (1.0 - 0.2 * gcr) * (1.0 - 0.45 * max(-plw, 0.0) * min(plA, 1.0)) * (1.0 + 0.1 * max(plw, 0.0) * min(plA, 1.0));
  m.rough = clamp(0.42 + 0.14 * (1.0 - gloss) + 0.08 * mk + 0.15 * fold + 0.012 * lod, 0.38, 0.9) + 0.08 * fold;
  m.spec = clamp(0.02 + 0.3 * lobe * sheen, 0.0, 0.32);
  m.wrap = mix(0.05, 0.15, thin * (1.0 - fold));
  m.rim = 0.25 * (1.0 - 0.5 * fold); m.ao = 0.8;

  m.indirect = 1.0 + c_wLAVA * mix(0.2, 0.9, fold);

  let topv = smoothstep(0.1, 0.7, g.y) * select(1.0, 0.5, under) * (1.0 - fold);
  tr *= 1.0 - 0.60 * topv; m.albedo *= 1.0 - 0.30 * topv; m.spec *= 1.0 - 0.5 * topv;

  let lit = c_wLIT * smoothstep(-0.17, 0.15, 0.5 * (dot(g, SUN) + dot(n, SUN))) * (1.0 - 0.35 * smoothstep(0.3, 0.9, fold));
  let centre = select((1.0 - 0.8 * pu2 * pu2) * (1.0 + 0.4 * ph), 0.7, lead);
  let drift = c_broad(vec3f(i.s0.xy * vec2f(9.0, 5.5), f32(side) * 3.1 + 1.7));
  let figure = mix(mix(1.05, 0.75, smoothstep(0.12, 0.6, th)) * (1.0 - 0.65 * clamp(vein * 1.8, 0.0, 1.0)) * (1.0 - 0.25 * band) * (0.9 + 0.15 * centre) * (1.0 + 0.3 * drift) * clamp(1.0 + 0.6 * rel, 0.75, 1.25), 0.85 * (1.0 - 0.3 * clamp(vein * 1.8, 0.0, 1.0)) * (1.0 + 0.2 * drift), smoothstep(0.5, 1.0, fold));
  m.albedo *= mix(vec3f(1.0), vec3f(1.25, 0.92, 0.75) * 0.6 * figure, lit);
  m.sunOcc *= mix(1.0, 0.4 * sqrt(clamp(1.0 + 1.5 * (dot(n, SUN) - dot(g, SUN)), 0.6, 1.4)), lit);
  m.spec *= 1.0 - 0.9 * lit;
  m.occ *= 1.0 - 0.7 * lit;
  tr *= 1.0 - 0.35 * lit;

  let gshape = smoothstep(0.5, 1.0, fold) * select(1.0, 0.0, lead);
  let skyf = clamp(0.5 + 0.5 * dot(n, normalize(vec3f(SUN.x * 0.5, 1.0, SUN.z * 0.5))), 0.0, 1.0);
  m.albedo *= mix(1.0, mix(0.5, 1.55, smoothstep(0.25, 0.8, skyf)), gshape);
  m.occ = min(1.0, m.occ * mix(1.0, mix(0.65, 1.1, skyf), gshape));
${WD.mat}  m.trans = max(tr * 0.36 * c_wTRANS * c_u.ch.w, vec3f(0.0005));
${gwPost()}
}`;
export const MEMB_FS = { toString: MEMB_FS_ };
