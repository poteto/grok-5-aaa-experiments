import { steelMaps } from './steel-maps.js';
import { steelResidue } from './steel-bits.js';
export const STEEL_LOOK = {};

export const STEEL_KNOBS = [1.2, 1.0, 0.4, 1.2, 0.6, 0.5, 0.6, 0.9];

export const steelTex = (food) => steelMaps(food).tex;
export const steelWear = (food) => steelMaps(food).wear;
export const steelExtra = (food) => steelMaps(food).extra;

export const steelBits = steelResidue;
export const STEEL = /* wgsl */ `
fn st_uv(P: vec3f) -> vec2f { return P.xz/0.21*0.5+0.5; }
fn st_tilt(n0: vec3f, g: vec2f, k: f32) -> vec3f {
  let d = fromWok(vec3f(g.x, 0, g.y)); return normalize(n0 + (d - n0*dot(d, n0))*k);
}

fn steelIn(s0: S, i: VO, n0: vec3f, v: vec3f, fw: f32, det: f32) -> S {
  var s = s0; let P = i.l; let uv = st_uv(P);
  let T = textureSampleLevel(wokT, lin, uv, 0.0); let W = textureSampleLevel(wearT, lin, uv, 0.0);
  let X = textureSampleLevel(xT, lin, uv, 0.0);
  let inv = 1.0/max(u.k6.x, 0.05); //
  if (i.c.a > 0.5) { //
    s.alb = i.c.rgb*inv; s.metal = 0; s.f0 = vec3f(0.04)*inv; s.rough = 0.45; s.n = n0; s.cn = n0;
    s.coat = i.q.x*0.3*inv; s.crough = 0.3; s.wet = 0.2; s.ao = 1.0 - 0.4*i.uv.x; return s;
  }
  let worn = sat(T.b*u.k14.z); let scr = T.a*0.35*(0.4+0.6*det); let crust = sat(ss(0.0, 0.85, W.b)*u.k14.w);
  let lump = ss(0.5, 1.0, W.b); let dry = W.a; let tone = X.b;
  let sauce = sat(W.r*u.k14.x); let cover = ss(0.02, 1.0, sauce);
  let oil = sat(W.g*(1.0-0.2*cover*dry)*u.k14.y);
  let fleck = ss(0.25, 0.6, X.a)*(0.5+0.5*det);

  //
  var alb = mix(vec3f(0.013,0.009,0.0065), vec3f(0.028,0.017,0.010), tone)*u.k15.w;
  var f0 = mix(vec3f(0.04,0.034,0.03), vec3f(0.055,0.043,0.034), tone)*u.k15.w;
  var metal = 0.4; var rough = 0.32 + 0.1*tone;
  alb = mix(alb, vec3f(0.075,0.062,0.05)*(0.8+0.4*tone), worn);
  f0 = mix(f0, vec3f(0.15,0.13,0.11)*(0.8+0.4*tone), worn); metal = mix(metal, 0.7, worn);
  rough = mix(rough, 0.34, worn);
  //
  f0 = mix(f0, vec3f(0.22,0.2,0.18), scr*0.6*(1.0-crust*0.7));
  alb = mix(alb, vec3f(0.07,0.06,0.052), scr*0.5*(1.0-crust*0.7)); metal = mix(metal, 0.8, scr*0.6);
  //
  alb = mix(alb, mix(vec3f(0.003,0.0026,0.0023), vec3f(0.011,0.0085,0.007), lump), crust);
  f0 = mix(f0, vec3f(0.015), crust); metal *= 1.0-crust; rough = mix(rough, 0.75, crust);
  //
  let fresh = mix(vec3f(0.11,0.05,0.018), vec3f(0.07,0.028,0.01), ss(0.45, 1.0, sauce));
  let dried = mix(vec3f(0.055,0.027,0.013), vec3f(0.035,0.018,0.01), ss(0.45, 1.0, sauce));
  alb = mix(alb, mix(fresh, dried, dry)*(1.0-0.6*crust), cover*0.75*(1.0-0.5*crust)); metal *= 1.0-0.6*cover;
  f0 = mix(f0, vec3f(0.035,0.03,0.026), cover*0.7); rough = mix(rough, mix(0.25, 0.45, dry), cover);
  //
  alb = mix(alb, mix(vec3f(0.06,0.03,0.013), vec3f(0.18,0.10,0.04), ss(0.45, 0.9, X.a))*(1.0-0.6*crust), fleck);
  metal *= 1.0-fleck; f0 = mix(f0, vec3f(0.04), fleck);

  let g = (T.rg-0.5)*2.0; let og = (X.rg-0.5)*2.0;
  s.n = st_tilt(n0, g, u.k15.z*u.k19.y*(0.6+0.4*det));
  s.cn = st_tilt(n0, og, u.k15.z*u.k19.y);
  //
  let skin = 0.18*(1.0-crust);
  let coat = max(max(skin, 0.7*oil*(1.0-0.5*fleck)), 0.5*cover*(1.0-0.6*dry)*(1.0-crust));
  //
  alb = alb / (1.0 - 0.55*coat*0.6);
  s.alb = alb*inv; s.f0 = f0*inv; s.metal = metal; s.rough = rough;
  s.coat = coat*inv; s.crough = mix(0.35, 0.13, oil) + (1.0-det)*0.04;
  s.wet = max(oil, 0.6*cover*(1.0-dry)*(1.0-crust));
  s.aniso = 0.15*worn*(1.0-cover); s.tang = normalize(fromWok(vec3f(-P.z, 0, P.x)) + 1e-6);
  s.ao = i.q.w*(1.0-crust*(0.6-0.15*lump));
  return s;
}
fn steelOut(s0: S, i: VO, n0: vec3f, v: vec3f, fw: f32, det: f32) -> S {
  var s = s0; let P = i.l; let r = length(P.xz)/0.21; let a = N(P*5.0); let b = N(P*18.0); let c = N(P*70.0);
  let ang = atan2(P.z, P.x); let dir = vec2f(cos(ang), sin(ang));
  let drip = N(vec3f(dir*2.0, r*0.5)).r;
  //
  let lick = N(vec3f(dir*1.3, r*0.7+3.0)).r*0.65 + N(vec3f(dir*4.0, r*1.5)).g*0.35;
  let far = dir.y*0.08;
  let soot = ss(1.02, 0.6, r + (a.r-0.5)*0.3 + (lick-0.5)*0.45*u.k19.y - far);
  //
  let heat = sat((1.05-r)*2.2 + (a.a-0.5)*0.4 + far*2.0);
  let tint = mix(mix(vec3f(1.0,0.97,0.93), vec3f(1.0,0.78,0.55), ss(0.0,0.4,heat)), vec3f(0.72,0.78,1.0), ss(0.4,0.8,heat));
  s.alb = mix(vec3f(0.05,0.045,0.04)*tint, vec3f(0.02,0.019,0.018), soot)*(0.7+0.6*b.r)*(0.8+0.4*c.g);
  //
  let ride = ss(0.07, 0.0, abs(r-0.72+(b.a-0.5)*0.06)) * ss(0.35, 0.65, N(vec3f(dir*3.0, 7.0)).r) * u.k19.y;
  s.metal = max(0.6*(1-soot), ride*0.6); s.f0 = mix(vec3f(0.035), vec3f(0.13,0.12,0.11)*tint, sat(s.metal*1.7));
  s.rough = mix(0.38, 0.65, soot*(1-ride)) + (c.r-0.5)*0.15;
  //
  let run = ss(0.58, 0.72, drip + (r-0.8)*0.6) * ss(0.6, 0.9, r);
  s.alb = mix(s.alb, vec3f(0.035,0.02,0.01), run*0.7); s.metal *= 1.0-0.6*run;
  s.coat = max(ss(0.6,0.75,drip)*(1-soot)*0.3, run*0.25*(1-soot)); s.crough = 0.25;
  //
  let cr = sat(ss(0.55, 0.95, r + (a.a-0.5)*0.5) * (0.5 + b.r)) * u.k19.z;
  let knob = N(P*vec3f(26.0, 40.0, 26.0)).b;
  s.alb = mix(s.alb, mix(vec3f(0.022,0.018,0.015), vec3f(0.07,0.045,0.025), ss(0.3,0.8,knob*0.6+c.r*0.4)), cr*0.7);
  s.metal *= 1.0-0.6*cr; s.rough = mix(s.rough, 0.7, cr*0.7);
  let T = textureSampleLevel(wokT, lin, st_uv(P), 0.0); let g = (T.rg-0.5)*2.0;
  s.n = st_tilt(bumpN(n0, grad3(P*12.0, 0)+grad3(P*50.0,1)*0.5+grad3(P*vec3f(26.0, 40.0, 26.0),2)*(0.3+0.9*cr), 0.2), -g, 0.6*u.k19.y);
  return s;
}
fn steelRim(s0: S, i: VO, n0: vec3f, v: vec3f, fw: f32, det: f32) -> S {
  //
  var s = s0; let P = i.l; let d = normalize(P.xz + 1e-6);
  let an = atan2(d.y, d.x); let b = N(vec3f(d*2.5, 0.7));
  let pat = 0.5 + 0.22*sin(an*3.0+0.8) + 0.16*sin(an*7.0+2.1) + 0.1*sin(an*13.0+4.0) + (b.a-0.5)*0.5;
  let bare = max(ss(0.55, 0.8, pat), sat(i.q.y*(0.6+0.8*b.r)));
  s.metal = mix(0.3, 1.0, bare); s.alb = vec3f(0.02,0.016,0.013);
  s.f0 = mix(vec3f(0.05,0.045,0.04), vec3f(0.18,0.165,0.15), bare); s.rough = mix(0.6, 0.42, bare)+0.08*b.g;
  s.ao = mix(0.7, 1.0, bare);
  return s;
}
//
fn st_lamp(rc: vec3f, c: vec3f, ext: vec2f) -> f32 {
  let d = normalize(c); let z = dot(rc, d); if (z < 0.2) { return 0.0; }
  let tx = normalize(cross(vec3f(0.3,0.2,1), d)); let ty = cross(d, tx); let q = vec2f(dot(rc, tx), dot(rc, ty))/z/ext;
  return exp(-dot(q,q)*2.0);
}
//
fn steelGlint(s: S, i: VO, rc: vec3f, cnv: f32, occ: f32) -> vec3f {
  if (s.wet <= 0.01) { return vec3f(0); }
  let F = 0.06 + 0.94*pow(1.0-cnv, 5.0);
  //
  let fz = normalize(vec3f(u.wok[2].x, 0, u.wok[2].z) + vec3f(0,0,1e-5)); let fx = vec3f(fz.z, 0, -fz.x);
  let q = vec3f(dot(rc, fx), rc.y, dot(rc, fz));
  var c = vec3f(1.0,0.86,0.7)*st_lamp(q, vec3f(0.22,0.8,-0.56), vec2f(0.12,0.26))*7.0;
  c += vec3f(1.0,0.82,0.62)*st_lamp(q, vec3f(0.5,0.72,0.46), vec2f(0.11,0.24))*6.0;
  c *= 1.0 - u.voxs.z*0.8;
  return c*F*s.wet*u.k15.x*0.8*min(1.0, occ*1.54);
}
//
fn steelSpec(s: S, spec0: vec3f, wspec0: vec3f) -> vec3f {
  let top = max(u.k15.y, 0.05)*(1.0 - 1.2*u.voxs.z);
  //
  let l0 = lum(spec0); let spec = spec0*vec3f(1.0,0.9,0.8)*(0.5+0.5*l0/(l0+0.05)) / (1.0 + l0 / (top*0.3));
  let l1 = lum(wspec0); let wspec = wspec0*vec3f(1.0, 0.88, 0.74)*(0.35+0.65*l1/(l1+0.08));
  return spec + wspec / (1.0 + l1 / top);
}
//
//
fn ld_w(d: vec3f) -> vec3f { return vec3f(dot(FR[6].xyz, d), dot(FR[7].xyz, d), dot(FR[8].xyz, d)); }
fn ld_tilt(n0: vec3f, g: vec3f, k: f32) -> vec3f { return bumpN(n0, ld_w(g), k); }
//
fn ld_temper(h: f32) -> vec3f {
  var c = mix(vec3f(1.0, 0.97, 0.93), vec3f(1.0, 0.8, 0.52), ss(0.05, 0.3, h));
  c = mix(c, vec3f(0.88, 0.58, 0.36), ss(0.28, 0.5, h));
  c = mix(c, vec3f(0.7, 0.47, 0.52), ss(0.48, 0.66, h));
  c = mix(c, vec3f(0.48, 0.57, 0.8), ss(0.64, 0.8, h));
  return mix(c, vec3f(0.6, 0.58, 0.58), ss(0.82, 1.0, h));
}
fn steelLadle(s0: S, i: VO, n0: vec3f, v: vec3f, fw: f32, det: f32) -> S {
  var s = s0; let P = i.l; let inv = 1.0/max(u.k6.y, 0.05);
  let fine = 1.0 - ss(0.0006, 0.0025, fw);
  let a = N(P*5.0 + 0.31); let b = N(P*13.0 + 0.17); let c = N(P*31.0 + 0.53);
  let bare = vec3f(0.42, 0.4, 0.38);
  let seas = mix(vec3f(0.07, 0.045, 0.028), vec3f(0.15, 0.092, 0.05), b.a);
  var f0 = bare; var alb = vec3f(0.03, 0.022, 0.016); var metal = 1.0; var rough = 0.32; var coat = 0.0;
  var crough = 0.2; var n = n0; var cn = n0; var wet = 0.0; var ao = 1.0;
  if (i.c.a > 0.6) { //
    let along = sat((0.305 - P.z)/0.22); //
    let streak = N(vec3f(P.x*45.0, P.y*45.0, P.z*4.0));
    let heat = sat(0.95 - along*1.5 + (a.r-0.5)*0.2);
    f0 = bare*0.85*ld_temper(heat);
    let grime = ss(0.9, 0.3, along*2.0 + (a.a-0.5)*0.7 + (streak.r-0.5)*0.7);
    let spot = ss(0.5, 0.72, b.r*0.6 + streak.r*0.4)*0.8;
    let g = sat(max(grime, spot));
    f0 = mix(f0, seas, g); rough = mix(0.3 + 0.12*streak.g, 0.42, g); metal = 1.0 - 0.5*g; alb = vec3f(0.06,0.036,0.02);
    let scuff = ss(0.62, 0.8, streak.a)*ss(0.3, 0.6, a.r);
    f0 = mix(f0, bare, scuff*0.5); rough = mix(rough, 0.24, scuff*0.6);
    coat = 0.35*g*(1.0-along); crough = 0.25;
    n = ld_tilt(n0, vec3f(streak.g-0.5, c.r-0.5, 0), 0.12*0.35);
    cn = n;
  } else {
    let q = vec2f(P.x, P.z - 0.36)/0.056; let r = length(q); let dir = q/max(r, 1e-3);
    let front = dir.y; //
    //
    let m = vec2f(q.x*0.6 - q.y*0.8, q.x*0.8 + q.y*0.6);
    let uv = m*0.46 + 0.5;
    let T = textureSampleLevel(wokT, lin, uv, 0.0); let W = textureSampleLevel(wearT, lin, uv, 0.0);
    let X = textureSampleLevel(xT, lin, uv, 0.0);
    let D = textureSampleLevel(detT, rep, vec2f(m.x*0.55, m.y*0.3) + 0.2, 0.0);
    let D2 = textureSampleLevel(detT, rep, vec2f(q.y*0.5, q.x*0.16) + 0.6, 0.0);
    let drag = D2.g;
    //
    let sw = N(vec3f(dir*0.35 + 0.2, r*1.6)).a*0.6 + N(vec3f(q.x*3.0, q.y*0.5, 0.7)).r*0.4;
    let scuff = ss(0.55, 0.7, sw);
    let scr = sat(max(T.a*1.8, max(D.a, D2.a)*1.5))*(0.5+0.5*fine);
    //
    let hp = vec3f(q*0.3, 0.4); let e = 0.04; let h0 = N(hp); let hx = N(hp+vec3f(e,0,0)); let hy = N(hp+vec3f(0,e,0));
    let hg = (vec2f(hx.b-h0.b, hy.b-h0.b)*0.5 + vec2f(hx.r-h0.r, hy.r-h0.r))/e*0.05;
    let work = ss(0.9, 0.3, length(q - vec2f(0, 0.4))); //
    if (i.q.x > 0.5) { //
      let an = atan2(dir.y, dir.x);
      let pat = 0.55 + 0.3*front + 0.15*sin(an*3.0+1.0) + 0.1*sin(an*7.0+0.4) + (b.r-0.5)*0.9 + (c.r-0.5)*0.4;
      let rub = ss(0.35, 0.75, pat);
      f0 = mix(vec3f(0.07,0.05,0.036), bare, rub); metal = mix(0.5, 1.0, rub); rough = mix(0.55, 0.3, rub) + 0.08*c.g;
      alb = vec3f(0.03,0.021,0.015); ao = mix(0.65, 1.0, rub);
    } else if (i.q.y > 0.5) { //
      let tone = X.b;
      let heat = sat(0.02 + length(q - vec2f(0.08, 0.3))*0.6 + (a.a-0.5)*0.3);
      let steel = bare*mix(vec3f(1), ld_temper(heat), 0.85)*(0.8+0.4*drag);
      //
      let rc = length(q - vec2f(0.08, 0.3)); //
      let sv = 0.25 + rc*0.8 + (tone-0.5)*0.6 + (a.r-0.5)*0.6 + (D.r-0.5)*0.35 + (drag-0.5)*0.3 - scuff*0.25;
      let g = sat(ss(0.5, 0.8, sv) + 0.1);
      f0 = mix(steel, seas*(0.75+0.5*tone), g); metal = mix(1.0, 0.55, g); rough = mix(0.28 + 0.14*drag, 0.42, g);
      alb = mix(vec3f(0.035,0.024,0.016), vec3f(0.075,0.048,0.028), tone);
      f0 = mix(f0, bare*1.3, scr*0.8); metal = mix(metal, 1.0, scr*0.8); rough = mix(rough, 0.25, scr*0.5);
      //
      let crust = sat(ss(0.78, 1.0, r - front*0.12 + (b.r-0.5)*0.25 + (c.g-0.5)*0.1)*(0.4+0.6*ss(0.3,-0.6,front)));
      f0 = mix(f0, vec3f(0.03,0.025,0.02), crust); alb = mix(alb, vec3f(0.012,0.009,0.007), crust);
      metal *= 1.0-0.8*crust; rough = mix(rough, 0.65, crust);
      //
      let sauce = sat(W.r*1.3)*(1.0-crust); let cover = ss(0.05, 1.0, sauce);
      alb = mix(alb, mix(vec3f(0.11,0.055,0.024), vec3f(0.055,0.028,0.014), W.a), cover*0.8);
      f0 = mix(f0, vec3f(0.07,0.048,0.03), cover*0.7); metal *= 1.0-0.55*cover;
      let fleck = ss(0.3, 0.6, X.a)*fine*0.6;
      alb = mix(alb, vec3f(0.12,0.065,0.028), fleck); metal *= 1.0-fleck; f0 = mix(f0, vec3f(0.04), fleck);
      let oil = sat(W.g*1.2 + 0.5*ss(0.6, 0.1, r))*(1.0-crust);
      coat = max(0.15*(1.0-crust), max(0.6*oil, 0.5*cover)); crough = mix(0.3, 0.12, oil); wet = oil*0.5;
      let tg = (T.rg-0.5)*2.0; let og = (X.rg-0.5)*2.0;
      let tg2 = vec2f(tg.x*0.6 + tg.y*0.8, -tg.x*0.8 + tg.y*0.6);
      let og2 = vec2f(og.x*0.6 + og.y*0.8, -og.x*0.8 + og.y*0.6);
      n = ld_tilt(n0, vec3f(hg.x + tg2.x*0.8, 0, hg.y + tg2.y*0.8), 0.5*u.k19.y);
      cn = ld_tilt(n0, vec3f(og2.x + hg.x*0.5, 0, og2.y + hg.y*0.5), 0.4*u.k19.y);
      ao = 1.0 - 0.3*crust;
    } else { //
      let heat = sat(0.95 - r*0.7 + (a.a-0.5)*0.25 + front*0.1);
      let steel = bare*ld_temper(heat);
      let rc = length(q - vec2f(0.0, 0.55));
      let band = ss(0.7, 0.95, r + (b.r-0.5)*0.3)*ss(-0.6, 0.3, front); //
      let sv = 0.3 + rc*0.6 + (X.b-0.5)*0.5 + (a.r-0.5)*0.5 + (drag-0.5)*0.4 - scuff*0.3 - band*0.6;
      let g = sat(ss(0.5, 0.8, sv) + 0.1);
      f0 = mix(steel*(0.8+0.4*drag), seas, g); metal = mix(1.0, 0.6, g); rough = mix(0.3 + 0.14*drag, 0.45, g);
      alb = mix(vec3f(0.04,0.027,0.017), vec3f(0.08,0.05,0.028), X.b);
      f0 = mix(f0, bare*1.3, scr*(0.5+0.4*work)); metal = mix(metal, 1.0, scr*0.7);
      let drip = ss(0.1, 0.8, W.r);
      f0 = mix(f0, vec3f(0.07,0.045,0.025), drip*0.6); metal *= 1.0-0.4*drip;
      alb = mix(alb, vec3f(0.08,0.04,0.015), drip*0.6);
      coat = 0.25 + 0.35*drip; crough = 0.22; wet = 0.5*drip*0.5;
      let tg = (T.rg-0.5)*2.0;
      n = ld_tilt(n0, vec3f(hg.x + (drag-0.5)*0.3 + tg.x*0.6, 0, hg.y + tg.y*0.6), 0.5*u.k19.y); cn = n;
    }
  }
  s.alb = alb; s.f0 = f0*inv; s.metal = metal; s.rough = rough; s.coat = coat; s.crough = crough; s.n = n; s.cn = cn;
  s.wet = wet; s.ao = i.q.w*ao;
  s.aniso = 0.25; s.tang = normalize(cross(n0, vec3f(0.01,1,0.02)));
  return s;
}
`;
