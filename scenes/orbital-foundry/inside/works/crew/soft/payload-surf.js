export const MODE = {
  foil: 1,
  tape: 2,
  cell: 3,
  metal: 4,
  paint: 5,
  grip: 6,
  carbon: 7,
  harness: 8,
  pad: 9,
  quilt: 10,
  web: 11,
  dish: 12,
  rubber: 13,
  thread: 14,
  knurl: 15,
};

export const GAIN = {
  foil: [1, 0],
  tape: [1.045, 0.001],
  cell: [0.954, 0],
  metal: [0.997, -0.007],
  paint: [1.002, -0.004],
  grip: [1.015, -0.003],
  harness: [0.923, 0],
  pad: [1.247, 0],
  quilt: [1.028, 0],
  web: [0.961, 0],
};
const G = (k) => GAIN[k][0].toFixed(4),
  GR = (k) => `(${GAIN[k][1].toFixed(4)})`;
const CODE = /* wgsl */ `
fn pl_vis(s: f32, f: f32) -> f32 { return saturate((s * 0.6 - f) / (s * 0.35)); }
fn plSurf(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0;
  let la = length(i.dpx); let lb = length(i.dpy);
  let fo = clamp(max(la, lb), 2e-5, 1.0);
  let f = clamp(max(min(la, lb), fo / 3.0), 2e-5, 1.0);
  // periodic patterns and slopes alias along the long axis of a grazing pixel
  let fg = max(sqrt(la * lb), fo * 0.6);
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + vec3f(1e-6));
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let uv = i.uv; let mode = i32(x.extra.w + 0.5);
  var g = vec2f(0.0); var col = s0.albedo; var tone = 1.0;

  if (mode == 1) {
    s.metal = 1.0 - x.extra.y;
  } else if (mode == 2) {
    //                                                                                     
    let strip = uv.y > 50.0; let p = select(uv, vec2f(uv.x, uv.y - 100.0), strip);
    let seg = p.x / 0.11; let hs = mk_h2v(vec2i(i32(floor(seg)), 3), 83u);
    g = (hs - 0.5) * 0.2 * (1.0 - mk_ss(0.01, 0.04, fo));
    if (strip) {
      let d = 0.008 - abs(p.y - 0.008); let lap = fract(seg) * 0.11 - 0.004;
      tone = (0.94 + 0.12 * hs.x) * (1.0 - 0.3 * mk_line(d - 0.0006, 0.0006, f)) * (1.0 - 0.35 * mk_line(lap, 0.0007, f)) * (1.0 - 0.12 * mk_line(lap - 0.006, 0.006, f));
      g.y += sign(0.008 - p.y) * 0.3 * saturate(1.0 - d / 0.003) * pl_vis(0.006, fg);
    }
    tone *= ${G('tape')};
    s.rough = clamp(s0.rough + mk_ss(0.004, 0.015, fo) * 0.1 + ${GR('tape')}, 0.2, 0.6); s.metal = 1.0 - x.extra.y;
  } else if (mode == 3) {
    //                                                                          
    let fc = max(f, fo * 0.8);
    var q = uv; var gm = mk_pulses(uv.y / 0.004, 0.12, f / 0.004) * 0.3;
    if (uv.x > 30.0) {
      let n = floor((uv - 40.0) / 0.04); q = (uv - 40.0 - n * 0.04 - 0.006) / 0.4;
      let idf = floor(n / 200.0); let S = (n - idf * 200.0) * 0.0005;
      let h = mk_h2v(vec2i(idf), 5u); g = (h - 0.5) * 0.12;
      let bb = max(mk_line(abs(q.x - S.x * 0.5) - S.x * 0.25, 0.0011, fc), mk_line(q.y - (S.y - 0.0016), 0.0012, fc));
      let tint = (q.x / S.x - 0.5) * (h.y - 0.5);
      col = mix(col, vec3f(0.5), bb * 0.52) * (0.85 + 0.3 * h.x) * (1.0 + tint * vec3f(0.8, 0.2, -0.1)) * ${G('cell')};
      gm = mix(mk_pulses(q.y / 0.004, 0.12, fc / 0.004) * 0.3, mk_pulses(q.y / 0.001, 0.1, fc / 0.001) * 0.36, pl_vis(0.002, fc));
      let dq = abs(q - 0.005); let dio = mk_step(0.003 - (dq.x + dq.y) * 0.7071, f);
      col = mix(col, vec3f(0.05, 0.05, 0.07), dio); gm *= 1.0 - dio;
    } else { tone = 0.85 + 0.3 * mk_h2(vec2i(floor(uv / 0.06)), 3u); }
    col = mix(col * tone, vec3f(0.3, 0.33, 0.4), gm); tone = 1.0;
    s.metal = 0.0; s.f0 = 0.012; s.rough = 0.6; s.coat = 0.0; s.coatRough = 0.5; s.aniso = 0.0;
  } else if (mode == 8) {
    //                                                                                  
    let d = (fract(uv.y / x.extra.x) - 0.5) * x.extra.x;
    let tie = max(mk_line(abs(d) - 0.0011, 0.001, f), mk_step(0.0024 - length(vec2f((fract(uv.x / 0.03) - 0.5) * 0.03, d * 0.8)), f));
    let pinch = exp(-abs(d) / 0.008);
    let wq = uv.x / 0.0025 + uv.y * 3.0; let t = fract(wq) - 0.5; let v = pl_vis(0.00375, fg);
    g = vec2f(-t * 0.9 * v * (1.0 - tie), sign(d) * pinch * 0.35);
    col *= (1.0 + ((mk_h2(vec2i(i32(floor(wq)), 2), 8u) - 0.5) * 0.3 + (0.3333 - 4.0 * t * t) * 0.5) * v) * (1.0 - 0.15 * pinch);
    col = mix(col, s0.albedo * 1.5 + vec3f(0.03, 0.028, 0.024), tie); tone = ${G('harness')};
  } else if (mode >= 9 && mode <= 11) {
    //                                               
    let pad = mode == 9; let web = mode == 11;
    let p = select(uv, uv.yx, web);
    //                    
    let wv = pl_vis(0.0018, fg); let wq = p / 0.0011; let wc = floor(wq); let wt = fract(wq) - 0.5;
    let wo = fract((wc.x + wc.y) / 4.0 + 0.01) < 0.5; let wa = select(wt.yx, wt, wo);
    var gg = select(vec2f(0.0, wt.y), vec2f(wt.x, 0.0), wo) * 0.35 * wv;
    tone = 1.0 + (0.3333 - 4.0 * wa.x * wa.x) * 0.22 * wv;
    var sa = vec3f(1.0, 0.0, 0.007); var sw = 0.0011; var tcol = s0.albedo * 1.5; var cav = 1.0;
    if (web) {
      let rib = sin(p.y / 0.004 * 6.2832) * pl_vis(0.006, fg);
      gg.y += rib * 0.2; tone *= (1.0 + rib * 0.08) * ${G('web')};
      //           
      let q = abs((fract((p - vec2f(0.0, 0.072)) / vec2f(0.03, 0.12)) - 0.5) * vec2f(0.03, 0.12));
      let bd = max(q.x - 0.008, q.y - 0.014); let xd = abs(q.x * 0.014 - q.y * 0.008) / 0.0161;
      sa = vec3f(select(bd, xd, bd < -0.001), q.x + q.y, 0.0035); sw = 0.0005; tcol = s0.albedo * 2.2;
    } else {
      let far = mk_ss(0.0008, select(0.0035, 0.002, pad), fg);
      let u = uv.x - 2.0 * floor(uv.x / 2.0 + 0.5);
      let cs = select(x.extra.xy, vec2f(0.06), pad);
      let q = select(uv, vec2f(u + uv.y, uv.y - u), pad) / cs; let c = fract(q) - 0.5;
      let pc = c * 2.0; let pa = pc * pc;
      let puff = (1.0 - pa.x) * (1.0 - pa.y);
      let pg = -pc * (0.4 + 0.6 * abs(pc)) * (1.0 - 0.6 * smoothstep(vec2f(0.85 - min(fg * 40.0, 0.5)), vec2f(1.0), pa));
      let dm = (0.5 - abs(c)) * cs; let ax = dm.x < dm.y; let qd = min(dm.x, dm.y);
      let tg = select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), ax);
      let hc = mk_h2(vec2i(floor(q)), 4u);
      //                                                             
      var d = qd; var al = dot(uv, tg); var dir = tg; var qv = 1.0;
      if (pad) {
        let sd = u - sign(u) * x.extra.x; let dc = abs(sd); let near = 1.0 - mk_ss(0.0, 0.04, dc);
        let ge = select(1.0, i.edge - 0.01, i.edge < 0.9);
        d = min(dc, ge); al = uv.y + uv.x * 0.5; dir = vec2f(0.0, 1.0);
        qv = (1.0 - near * 0.8) * pl_vis(0.03, fg);
        gg += vec2f(pg.x - pg.y, pg.x + pg.y) * (0.34 + 0.2 * far) * qv + vec2f(sign(sd) * near * (0.5 + 0.15 * far), 0.0);
        tone *= (1.0 + (puff - 0.444) * (0.24 + 0.16 * far) * qv) * (0.94 + 0.12 * hc) * (1.0 - 0.3 * near) * (1.0 - 0.15 * saturate(1.0 - ge / 0.025)) * (1.0 - 0.5 * mk_line(d, 0.0028, fo)) * ${G('pad')};
        cav = (1.0 - 0.3 * near) * (1.0 - 0.14 * (1.0 - puff) * qv);
        tcol = s0.albedo * 1.7 + 0.04; sw = 0.0012;
      } else {
        let near = 1.0 - mk_ss(0.0, 0.045, qd);
        //                                                  
        gg += sign(c) * tg.yx * near * 0.6;
        tone *= (0.9 + 0.16 * hc) * (1.0 + (puff - 0.444) * (0.06 + 0.1 * far)) * (1.0 - 0.35 * near) * (1.0 - 0.55 * mk_line(qd, 0.003, fo)) * (1.0 - 0.5 * (1.0 - mk_ss(0.004, 0.014, length(dm)))) * (${G('quilt')} - 0.025 * far);
        cav = 1.0 - 0.5 * near;
      }
      sa = vec3f(d - 0.01, al, 0.008);
      //                                           
      var pd = d; var pa2 = al;
      if (pad && uv.y - 0.1 < d) { pd = abs(uv.y - 0.1); pa2 = uv.x; dir = vec2f(1.0, 0.0); }
      let pv = pl_vis(0.02, fg);
      if (pd < 0.07 && pv > 0.0) {
        let sl = pa2 / 0.025; let h = mk_h2v(vec2i(i32(floor(sl)), 1), 5u);
        let t = (fract(sl) - 0.5 + (h.x - 0.5) * 0.3) / 0.17;
        let e = exp(-t * t) * saturate(1.0 - pd / (0.025 + 0.045 * h.y)) * step(0.2, h.x) * pv;
        gg += dir * t * e * select(0.8 + 0.5 * far, 1.1 + 0.6 * far, pad); tone *= 1.0 - 0.2 * e; cav *= 1.0 - 0.2 * e;
      }
    }
    //              
    let st = mk_line(sa.x, sw, f) * mk_pulses(sa.y / sa.z, 0.7, f / sa.z);
    col = mix(col * tone, tcol, st * select(0.7, 1.0, web)); tone = 1.0;
    g = select(gg, gg.yx, web);
    s.cavity *= cav;
  } else {
    //                                      
    let wear = x.extra.x; var r = s0.rough;
    //                                                               
    let ch = select(0.0, i.edge, i.edge < 1.5);
    //                                                  
    let sp = uv / 0.12; let c = vec2i(floor(sp)); let h = mk_h2v(c, 64u);
    var rub = 0.0; var mk = 0.0;
    if (h.x < 0.45 * wear) {
      let o = fract(sp) - 0.5; let l = vec2f(o.x + o.y * (h.y - 0.5), o.y - o.x * (h.y - 0.5));
      rub = saturate(1.3 - 1.3 * length(l / vec2f(0.36, 0.16)));
      let row = l.y / 0.03; let hr = mk_h2v(c * 7 + vec2i(i32(floor(row)), 3), 65u);
      mk = mk_line((fract(row) - 0.5) * 0.0036, 0.0005, f) * step(abs(l.x + (hr.x - 0.5) * 0.15), 0.08 + 0.2 * hr.y) * step(abs(l.y), 0.13) * step(0.3, hr.x);
    }
    r += 0.1 * rub;
    if (mode == 6) {
      col = mix(col, vec3f(0.55, 0.55, 0.56), max(mk * 0.7, ch * 0.35));
      let band = step(fract(uv.y / 0.06), 0.25);
      tone = (1.0 - 0.2 * mk_pulses(uv.y / 0.003, 0.3, fg / 0.003) * band) * ${G('grip')}; r += ${GR('grip')};
      g.y = sin(uv.y / 0.003 * 6.2832) * 0.25 * band * pl_vis(0.003, fg);
    } else if (mode == 5) {
      //                                                                  
      col = mix(col, vec3f(0.62, 0.62, 0.63), max(mk * 0.6, ch * 0.5)); s.metal = mix(s0.metal, 0.8, max(mk * 0.6, ch * 0.5));
      tone = (1.0 - 0.08 * rub) * ${G('paint')}; r += ${GR('paint')} + 0.1 * mk;
    } else {
      //                                                                          
      let vb = pl_vis(0.03, fg) * wear; let vm = pl_vis(0.008, fg);
      let bs = uv.y / 0.025 + 0.3 * sin(uv.y * 90.0); let ps = uv.y / 0.004;
      let hb = (mk_h2(vec2i(i32(floor(bs)), 1), 62u) - 0.5) * vb;
      let hp = (mk_h2(vec2i(i32(floor(ps)), 2), 68u) - 0.5) * vm * wear;
      r += hb * 0.12 + hp * 0.08 - 0.08 * mk - 0.1 * ch + ${GR('metal')};
      tone = (1.0 + hb * 0.07 + hp * 0.07 - 0.08 * (mk_pulses(bs, 0.05, fg / 0.025) - 0.05) * vb * step(0.0, hb) + 0.12 * mk - 0.05 * rub + 0.2 * ch) * ${G('metal')};
      g.y = sin(ps * 6.2832) * 0.03 * vm + sin(uv.y / 0.0008 * 6.2832) * 0.04 * pl_vis(0.0016, fg);
      if (mode >= 14) {
        let kn = mode == 15; let pt = x.extra.y; let t = fract(select(uv.y + uv.x * 0.08, uv.x, kn) / pt); let v = pl_vis(pt, fg);
        let sl = sin(t * 6.2832) * 0.65 * v; g += select(vec2f(0.0, sl), vec2f(sl, 0.0), kn);
        tone *= mix(0.88, 0.58 + 0.6 * (1.0 - abs(t - 0.5) * 2.0), v);
      }
    }
    s.rough = clamp(r, 0.08, 1.0);
  }
  s.albedo = col * tone;
  s.n = normalize(s.n - (T * g.x + B * g.y));
  return s;
}`;
import * as PT from './l2-paytex.js';
export const PAYLOAD_SHADERS = { plSurf: CODE };
PAYLOAD_SHADERS.plSurf = PT.swap(CODE);
export const ON = !globalThis.__cfg?.payload?.off;
const sh = (mode, a = 0, b = 0, c = 0) => ({ shader: 'plSurf', params: [a, b, c, MODE[mode]] });
/*                                                                                        */
export function refine(T, map) {
  if (!ON) return T;
  for (const k in map)
    if (T[k]) {
      const [mode, a, b, c] = map[k];
      Object.assign(T[k], sh(mode, a ?? T[k].params?.[0] ?? 0, b ?? T[k].params?.[1] ?? 0, c ?? 0));
    }
  PT.tag(T);
  return T;
}

export const HARD_MAP = {
  hTape: ['tape', 0.35, 0.1, 1],
  hCell: ['cell'],
  hCell2: ['cell'],
  hCell3: ['cell'],
  hAlu: ['metal', 0.8],
  hAluD: ['metal', 0.8],
  hTi: ['metal', 0.6],
  hGun: ['metal', 0.8],
  hBrass: ['metal', 0.4],
  hSpring: ['metal', 0.4],
  hGrip: ['grip', 0.8],
  hFrame: ['paint', 1],
  hCable: ['harness', 0.04],
  hCableW: ['harness', 0.03],
};
export const SOFT_MAP = { cradlePad: ['pad'], linerPad: ['quilt'], linerPad2: ['quilt'], cradleStrap: ['web', 1, 1] };
/*foil-hook*/
