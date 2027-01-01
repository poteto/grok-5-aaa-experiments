import { DETAIL } from './detail-hide.js';
import { MCELL } from './detail-layout.js';

const v3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(5)).join(',')})`;
const f1 = (v) => (+v).toFixed(4);

const FUNCS = (Dt) => /* wgsl */ `
@in ro c_df: array<vec4f>; @in ro c_ds: array<vec4f>; @in ro c_dm: array<vec4f>; @in ro c_dc: array<u32>;
@out tex c_od0: rgba8unorm; @out tex c_od1: rgba8unorm;
const DLO = ${v3(Dt.lo)}; const DDIM = vec3i(${Dt.dim.join(',')});
const DK = ${f1(DETAIL.bake)};
fn dfetch(ids: vec3u, bw: vec3f, k: u32) -> vec4f {
  return c_df[ids.x * 2u + k] * bw.x + c_df[ids.y * 2u + k] * bw.y + c_df[ids.z * 2u + k] * bw.z;
}
struct Marks { scar: f32, h: f32, halo: f32, scr: f32, sh: f32, fresh: f32 };
fn dmarks(p: vec3f, n: vec3f, tx: f32) -> Marks {
  var o = Marks(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let cI = clamp(vec3i(floor((p - DLO) / ${f1(MCELL)})), vec3i(0), DDIM - 1);
  let ci = u32(cI.x + cI.y * DDIM.x + cI.z * DDIM.x * DDIM.y); let base = u32(DDIM.x * DDIM.y * DDIM.z + 1);
  let c0 = c_dc[ci]; let c1 = c_dc[ci + 1u];
  if (c0 == c1) { return o; }
  let rag = vn(p * 9.0 + 3.0) - 0.5; let rag2 = vn(p * 23.0 + 8.0) - 0.5;
  for (var it = 0u; it < 96u; it++) {
    if (c0 + it >= c1) { break; }
    let k = c_dc[base + c0 + it] * 5u;
    let A = c_dm[k]; let B = c_dm[k + 1u]; let N = c_dm[k + 2u]; let Q = c_dm[k + 4u];
    if (dot(N.xyz, n) < 0.25) { continue; }
    let ab = B.xyz - A.xyz; let L2 = max(dot(ab, ab), 1e-8);
    let u = sat(dot(p - A.xyz, ab) / L2); var d = p - (A.xyz + ab * u);
    let dz = dot(d, N.xyz); if (abs(dz) > Q.z) { continue; }
    d -= N.xyz * dz; let dist = length(d); if (dist > Q.y) { continue; }
    let C = c_dm[k + 3u]; let t = mix(C.x, C.y, u); let w = mix(A.w, B.w, u); let sd = C.z * 50.0;
    let fadeN = smoothstep(0.25, 0.55, dot(N.xyz, n)) * (1.0 - smoothstep(Q.z * 0.6, Q.z, abs(dz)));
    let along = t * Q.x;
    if (N.w < 0.5 || N.w > 2.5) {

      let bite = N.w > 2.5;

      let heal = select(smoothstep(0.2, 0.45, vn(vec3f(along * 2.0, sd, 21.0)) + 0.3 * (1.0 - abs(t - 0.45) * 2.0)), 1.0, bite);
      let wob = (0.7 + 0.6 * vn(vec3f(along * 3.5, sd, 1.0)) + 0.6 * rag + 0.3 * rag2) * mix(0.5, 1.0, heal);
      let ww = max(w * wob, 0.004); let x = dist / ww;
      let ends = smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.78, t);
      let core = (1.0 - smoothstep(0.3, 1.15, x)) * C.w * fadeN * mix(0.45, 1.0, heal) * (0.75 + 0.4 * vn(vec3f(along * 5.0, sd, 9.0))) * mix(0.5, 1.0, ends);
      let welt = exp(-x * x * 1.6);
      let side = cross(N.xyz, ab * inverseSqrt(L2)); let sv = dot(d, side);
      let crease = sin(along * 45.0 + 4.0 * vn(vec3f(along * 6.0, sd, 3.0)) + sv * 20.0) * (1.0 - smoothstep(1.0, 3.0, x)) * smoothstep(0.7, 1.3, x);
      let amp = clamp(w / 0.05, 0.4, 1.3) * C.w * fadeN * mix(0.5, 1.0, heal);
      let hh = (0.024 * welt * (0.8 + 0.5 * rag) + 0.004 * crease * (0.5 + rag)) * amp;
      if (abs(hh) > abs(o.h)) { o.h = hh; }
      o.scar = max(o.scar, core);
      o.halo = max(o.halo, (1.0 - smoothstep(0.8, 2.6, x + rag)) * C.w * fadeN * sat(w / 0.02) * mix(0.5, 1.0, heal));
        } else if (N.w < 1.5) {
      let ww = max(w * (0.7 + 0.6 * vn(vec3f(along * 8.0, sd, 2.0))), tx * 0.8);
      let brk = smoothstep(0.25, 0.5, vn(vec3f(along * 5.0, sd, 5.0)) + 0.15);
      let s = (1.0 - smoothstep(ww * 0.4, ww * 1.3, dist)) * C.w * brk * fadeN * sat(w / 0.006);
      o.scr = max(o.scr, s); o.sh = min(o.sh, -0.005 * s);
    } else {

      let e = dist / max(w, 0.01) + 1.6 * (fbm3(p * 3.5 + sd) - 0.5) + 0.4 * rag;
      let core = (1.0 - smoothstep(0.7, 0.95, e)) * C.w * fadeN;
      let rim = exp(-(e - 0.95) * (e - 0.95) * 60.0) * fadeN;
      let ang = fbm3(p * 10.0 + sd);
      let hh = (0.012 * rim + core * ((ang - 0.5) * 0.03 - 0.006)) * C.w;
      if (abs(hh) > abs(o.h)) { o.h = hh; }
      o.scar = max(o.scar, core * (0.55 + 0.6 * ang));
      o.halo = max(o.halo, (1.0 - smoothstep(0.9, 1.5, e)) * 0.8 * fadeN);
    }
  }
  return o;
}

fn ddamage(kind: f32, q: vec2f, sd: f32, e: f32) -> vec3f {
  let nz_ = vn(vec3f(q * 4.0, sd * 40.0)) - 0.5;
  if (kind < 1.5) {

    let c = vec2f(0.75, (fract(sd * 9.1) - 0.5) * 1.2); let r = 0.45 + 0.35 * fract(sd * 3.7);
    let d = length((q - c) * vec2f(1.0, 0.8)) + 0.25 * nz_ + 0.08 * sin(atan2(q.y - c.y, q.x - c.x) * 7.0);
    let cut = 1.0 - smoothstep(r - 0.05, r + 0.05, d);
    let face = (1.0 - smoothstep(r, r + 0.3, d));
    return vec3f(1.0 - 0.85 * cut, max(face * 0.9, cut * 0.5), 0.0);
  }
  if (kind < 2.5) {

    let ca = (fract(sd * 5.7) - 0.5) * 2.4; let ax = vec2f(cos(ca), sin(ca)); let pe = vec2f(-ax.y, ax.x);
    let s = dot(q, ax); var o = dot(q, pe) + 0.18 * (vn(vec3f(s * 3.0, sd * 30.0, 0.0)) - 0.5) * 2.0 + 0.05 * nz_;
    let wdt = 0.11 * (1.0 - smoothstep(-0.2, 1.0, -s)) + 0.02;
    var cr = 1.0 - smoothstep(wdt * 0.5, wdt * 1.4, abs(o));
    let br = abs(o - (s - 0.1) * 0.9);
    cr = max(cr, (1.0 - smoothstep(0.03, 0.1, br)) * step(0.1, s) * (1.0 - smoothstep(0.3, 0.9, s)));
    let tilt = select(0.8, 1.0, o > 0.0);
    return vec3f(tilt * (1.0 - 0.9 * cr), 0.35 * (1.0 - smoothstep(wdt, wdt * 3.0, abs(o))) * (1.0 - cr), cr);
  }

  let pit = smoothstep(0.1, 0.5, e + 0.3 * nz_);
  return vec3f(1.0 - 0.95 * pit, 0.8 * pit, 0.0);
}
`;

const AFTER_SCALES = /* wgsl */ `
  let DF = dfetch(ids, bw, 0u); let DG = dfetch(ids, bw, 1u);
  var dFresh = 0.0; var dCrack = 0.0; var dSpeck = 0.0; var dGl = 0.0; var dBig = 0.0; var dSid = 0.5;
  var dEdge = 0.5; var dQ = vec2f(0); var dC = p; var dZone = 0.0;
  if (d1 < 1.0) {
    let DS = c_ds[k1 / 5u]; let E_ = c_sc[k1 + 3u]; let A_ = c_sc[k1]; let R_ = 0.5 * (A_.w + c_sc[k1 + 1u].w);
    let e_ = (min(d2, R_ * 1.3 + d1) - d1) / R_;
    dSpeck = DS.y; dGl = DS.z; dZone = DS.w; dBig = step(0.5, DS.w); dSid = E_.y; dEdge = e_; dQ = q1; dC = A_.xyz;
    if (dBig > 0.5) {

      sf = c_sc[k1 + 4u].x; sc = mix(v2.g, c_sc[k1 + 4u].y, 0.9);
      let gl_ = sin(e_ * 20.0 + 3.0 * vn(vec3f(q1 * 2.0, E_.y * 20.0))) * smoothstep(0.15, 0.5, e_);
      hs *= 1.0 + 0.07 * gl_;
      net = mix(0.55, 1.0, smoothstep(0.0, 0.3, e_));
    }
    if (DS.x > 0.5) {
      let dm = ddamage(DS.x, q1, E_.y, e_);
      hs *= dm.x; cover *= dm.x; crown *= dm.x; dFresh = dm.y; dCrack = dm.z;
      net = mix(net, 0.5, dm.y * 0.6) * (1.0 - 0.6 * dm.z);
      rough = mix(rough, 0.8, max(dm.y, dm.z));
      if (DS.x > 2.5) { hs -= 0.006 * dm.y; }
    }
  }
  if (ost > 0.0) {
    let DS = c_ds[ko / 5u]; let E_ = c_sc[ko + 3u];
    dSpeck = mix(dSpeck, DS.y, ost); dGl = mix(dGl, DS.z, ost); dBig = max(dBig, ost);
    if (ost > 0.5) { dSid = E_.y; dC = c_sc[ko].xyz; dQ = qo; dEdge = po_; dZone = 7.0; }
    if (DS.x > 0.5) {
      let dm = ddamage(min(DS.x, 2.0), qo, E_.y, po_); hs *= mix(1.0, dm.x, ost); crown *= mix(1.0, dm.x, ost);
      dFresh = max(dFresh, dm.y * ost); dCrack = max(dCrack, dm.z * ost); net *= 1.0 - 0.6 * dm.z * ost;
    }
  }
`;

const BEFORE_H = /* wgsl */ `
  let MK = dmarks(p, n, tx);
  dFresh *= 1.0 - hm_; dCrack *= 1.0 - hm_; dSpeck *= 1.0 - hm_;
  let dEn = mix(1.0, mix(0.55, 1.3, DG.y), (1.0 - head) * sat(DK));
  //
  var dFold = 0.0;
  let dTr = 1.0 - sat(DG.z + DG.w);
  let dNeck = smoothstep(-7.9, -7.0, p.z) * smoothstep(-2.4, -3.6, p.z);
  let dFm = sat(max(max(dNeck * smoothstep(0.9, 0.2, v6.x), X.x * 1.5), max(0.8 * v5.z, 0.7 * DG.w * smoothstep(-2.6, -1.6, p.y) * smoothstep(-0.2, -1.0, p.y) + 0.6 * DG.z * smoothstep(4.6, 3.8, abs(p.x)) * smoothstep(2.6, 3.4, abs(p.x))))) * (1.0 - head);
  if (dFm > 0.03) {
    let fu_ = select(p.z + 0.45 * p.y, select(-p.y + 0.3 * p.z, abs(p.x) + 0.3 * p.z, DG.z > 0.5), dTr < 0.5);
    let fv_ = select(p.y + 0.5 * abs(p.x), select(p.z + p.x, p.z + p.y, DG.z > 0.5), dTr < 0.5);
    dFold = fork(fu_ * 0.75 + 3.0, fv_ * 0.8, 29.0 + select(0.0, 7.0, p.x < 0.0)) * dFm * smoothstep(0.25, 0.55, vn(p * 0.8 + 77.0));
    h += (dFold + 0.25 * dFm) * 0.035 * DK;
  }
  //
  h += (fbm3(p * 1.1 + 500.0) - 0.5) * 0.03 * (1.0 - head) * DK;
`;

const BEFORE_STORE = /* wgsl */ `
  var dCol = col; var dCs = cs; var dSad = sad;
  let dK1 = sat(DK);
  let dJ = (dSid - 0.5) * (1.0 - hm_) + jit * 0.3 * hm_;
  let dPlate = dBig * (1.0 - hm_) * (1.0 - smoothstep(0.3, 0.7, belly) * step(dZone, 6.5) * step(1.5, dZone));

  let wq_ = p + (vec3f(vn(p * 1.3 + 1.0), vn(p * 1.3 + 6.0), vn(p * 1.3 + 11.0)) - 0.5) * 0.7;
  let fq_ = mix(1.0, 2.2, head);
  let m1 = fbm3(wq_ * 0.9 * fq_ + 700.0); let m2 = fbm3(wq_ * 2.6 * fq_ + 800.0); let m3 = vn(wq_ * 7.0 * fq_ + 900.0);
  let blot = smoothstep(0.50, 0.60, m1 * 0.6 + m2 * 0.4 + dJ * 0.12);
  let pale = smoothstep(0.56, 0.66, m2 * 0.6 + m3 * 0.4 + dJ * 0.15) * smoothstep(0.4, 0.6, vn(p * 0.7 + 55.0));
  dCol *= mix(1.0, mix(1.12, mix(0.7, 0.6, DG.z), blot) * (1.0 + 0.3 * pale), dK1 * (1.0 - dPlate));
  var dWarm = DF.x + (m2 - 0.5) * 1.2 + dJ * 0.5 + 0.6 * max(dSpeck, 0.0) - 0.3 * blot;
  var dGloss = DG.x + 0.35 * dGl * crown - 0.3 * blot;
  if (dPlate > 0.0) {

    let h1 = fract(dSid * 91.7); let h2 = fract(dSid * 37.3); let h3 = fract(dSid * 13.9);
    let cw = dC + (vec3f(vn(dC * 1.3 + 1.0), vn(dC * 1.3 + 6.0), vn(dC * 1.3 + 11.0)) - 0.5) * 0.7;
    let field = fbm3(cw * 0.8 + 700.0) * 0.6 + fbm3(cw * 2.2 + 800.0) * 0.4 + (h1 - 0.5) * 0.16 + (sf - 0.4) * 0.3;
    let darkP = smoothstep(0.52, 0.55, field);

    let off = (vec2f(h2, h3) - 0.5) * 0.5;
    let inner = dEdge - 0.25 * length(dQ - off) + 0.3 * (vn(vec3f(dQ * 2.5, dSid * 60.0)) - 0.5);
    let thr = mix(-0.05, 0.6, smoothstep(0.42, 0.56, field)) + 0.12 * (h2 - 0.5);
    let heart = smoothstep(thr - 0.08, thr + 0.08, inner);
    let lightV = 1.15 + 0.2 * (h3 - 0.5); let darkV = 0.72 + 0.12 * h2;
    var pc = mix(darkV, lightV, heart * (1.0 - 0.8 * darkP));

    let calm = smoothstep(0.35, 0.65, vn(dC * 0.6 + 222.0));
    pc *= mix(mix(0.9, 0.78, calm), 1.0, smoothstep(0.0, 0.12, dEdge));
    pc *= 0.94 + 0.12 * vn(vec3f(dQ * 5.0, dSid * 30.0)) + 0.12 * clamp(dQ.x, -1.0, 1.0);
    pc = mix(pc, 1.3, step(0.95, h1) * heart * 0.5);
    var zk = 0.75;
    if (dZone < 1.5) { zk = 0.85; } else if (dZone < 2.5) { zk = 0.7; } else if (dZone < 3.5) { zk = 0.6; } else if (dZone < 4.5) { zk = 0.6; } else if (dZone > 5.5 && dZone < 6.5) { zk = 0.45; }
    let amt = zk * mix(0.7, 1.0, calm) * dPlate * dK1;
    dCol = mix(dCol, v2.r * pc * (1.0 - 0.6 * dCrack) * mix(1.0, 1.3, dFresh), amt);
    dSad = mix(dSad, max(darkP * 0.45, dSad * 0.5), amt);
    dWarm = mix(dWarm, DF.x + 0.45 * heart * (1.0 - darkP) - 0.25 * darkP + (h2 - 0.5) * 0.5, amt);
    dGloss = mix(dGloss, 0.6 * DG.x + (h3 - 0.5) * 1.0 * smoothstep(0.1, 0.4, dEdge) - 0.5 * (1.0 - smoothstep(0.0, 0.2, dEdge)), dPlate * dK1);
    rough = mix(rough, mix(0.8, 0.45 + 0.2 * h2, smoothstep(0.1, 0.45, dEdge)), dPlate * dK1 * (1.0 - dFresh));
  }

  dCol *= 1.0 + select(0.45, 0.55, dSpeck > 0.0) * dSpeck * smoothstep(0.1, 0.5, net) * dK1 * (1.0 - 0.6 * dPlate);
  dCol *= (1.0 + 0.4 * dFold * dK1) * (1.0 - 0.6 * dCrack * (1.0 - dPlate));
  dCol = mix(dCol, dCol * 1.3 + 0.08, dFresh * 0.7 * dK1 * (1.0 - dPlate));

  let dScr = MK.scr * mix(0.25, 1.0, smoothstep(0.2, 0.7, net));
  dCol = mix(dCol, dCol * 1.4 + 0.1, dScr * 0.7 * dK1);

  let dScar = sat(MK.scar) * (1.0 - mouth);
  dCol *= 1.0 - 0.3 * MK.halo * (1.0 - dScar) * dK1;
  dCol = mix(dCol, 1.15 + 0.3 * (m3 - 0.5), dScar * dK1);
  dSad *= 1.0 - 0.8 * dScar * dK1;
  h = h + MK.h * DK + MK.sh * DK;
  rough += (0.06 * dGl - 0.06 * DG.x) * crown * dK1 * (1.0 - head) * (1.0 - dPlate);
  rough = mix(rough, 0.42, dScar * 0.7 * dK1);
  rough = mix(rough, 0.7, dScr * 0.6);

  let gap_ = 1.0 - smoothstep(0.1, 0.75, net);
  let drift = DF.z * (0.2 + 1.6 * fbm3(p * 3.0 + 1200.0));
  let grit = vn(p * 28.0 + 4.0);
  var dAsh = sat((drift - 0.25) * 1.6) ;
  dAsh = sat(smoothstep(0.25, 0.7, dAsh * (0.2 + 1.0 * gap_) + 0.3 * (grit - 0.5) + 0.5 * sat(-dFold - deep) * DF.z) );
  dAsh = max(dAsh, smoothstep(0.85, 1.25, drift + 0.4 * (m3 - 0.5)) * 0.45);

  let mn = fbm3(p * 3.0 + 1500.0); let mn2 = vn(p * 11.0 + 1600.0);

  let sq = select(select(p * vec3f(5.0, 5.0, 1.2), p * vec3f(6.0, 1.3, 6.0), DG.w > 0.5), p * vec3f(1.8, 6.0, 6.0), DG.z > 0.5);
  var dMud = 0.0; var mf = 0.0;
  if (DF.w > 0.02) {
    let streak = vn(sq + 1800.0) * 0.65 + vn(sq * 2.3 + 1900.0) * 0.35;
    mf = DF.w * 0.9 + (mn - 0.5) * 0.9 + (streak - 0.5) * 0.9 + (mn2 - 0.5) * 0.3;

    let fill = mf - 0.55 * (1.0 - gap_) * (1.0 - 0.5 * smoothstep(0.9, 1.3, mf)) - 0.25 * (dSid - 0.5);
    dMud = smoothstep(0.3, 0.5, fill) * smoothstep(0.02, 0.15, DF.w);
  }
  let spat = smoothstep(0.72, 0.78, vn(p * 9.0 + 1700.0) * 0.7 + vn(p * 21.0) * 0.3 + 0.25 * DF.w) * smoothstep(0.03, 0.2, DF.w);
  dMud = max(dMud, spat * 0.9);

  var dMc = 0.0;
  if (dMud > 0.05) {
    let cc = cell3(p * 9.0 + (mn - 0.5) * 2.0); dMc = (1.0 - smoothstep(0.02, 0.12, cc.x)) * smoothstep(0.8, 1.1, mf);
    h = mix(h, h * 0.85 + 0.006 + 0.012 * (mn - 0.5) + 0.006 * mn2 - 0.008 * dMc, dMud * dK1); }
  let dMudV = dMud * (0.55 + 0.45 * smoothstep(0.5, 1.1, mf)) * (1.0 - 0.4 * dMc);
  dCol *= 1.0 - 0.3 * dMc * dMud * dK1;
  rough = mix(rough, 0.85, dMud * dK1);

  let soot = 0.8 * head * smoothstep(-8.8, -10.1, p.z + (m2 - 0.5) * 1.5) * (0.45 + 0.55 * gap_) + 0.6 * sat(-dFold * 1.5 - deep) * (0.4 + m2);
  let keep_ = 1.0 - mouth;
  textureStore(c_od0, px, vec4f(dScar, dAsh * (1.0 - dMud) * (1.0 - 0.7 * dScr), dMudV, sat(max(dScr, dFresh * 0.8)) * (1.0 - dMud)) * keep_);
  textureStore(c_od1, px, vec4f(sat(0.5 + 0.5 * dWarm), sat(0.5 + 0.5 * dGloss), mix(DG.y, 0.15, dPlate), sat(soot) * keep_));
`;

const RES_FUNCS = /* wgsl */ `
@in tex c_id0; @in tex c_id1; @out tex c_od0: rgba8unorm; @out tex c_od1: rgba8unorm;
`;
const RES_BODY = /* wgsl */ `
  var D0 = textureLoad(c_id0, px, 0); var D1 = textureLoad(c_id1, px, 0);

  D0.g = sat(D0.g * (0.7 + 0.8 * cav) );
  rough = mix(rough, 0.92, D0.g * 0.8);
  D1.a = sat(D1.a + 0.35 * smoothstep(0.3, 0.8, cav) * smoothstep(0.45, 0.65, gm));
  textureStore(c_od0, po, D0); textureStore(c_od1, po, D1);
`;

const DOWN = /* wgsl */ `
@in tex s0; @in tex s1; @in tex sn; @out texA o: rgba8unorm; @out tex ov: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(gid.xy); var a = vec4f(0); var b = vec4f(0); var w = 0.0;
  for (var j = 0; j < 4; j++) {
    let q = px * 2 + vec2i(j & 1, j >> 1);
    if (textureLoad(sn, q, 0).z > 0.0) { a += textureLoad(s0, q, 0); b += textureLoad(s1, q, 0); w += 1.0; }
  }
  let iw = 1.0 / max(w, 1.0);
  textureStore(o, px, 0, a * iw); textureStore(o, px, 1, b * iw); textureStore(ov, px, vec4f(step(0.5, w)));
}`;
const DIL = /* wgsl */ `
@in texA s; @in tex sv; @out texA o: rgba8unorm; @out tex ov: rgba8unorm; @in uniform u: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(gid.xy); let Dm = vec2i(textureDimensions(sv)) - 1;
  var a = textureLoad(s, px, 0, 0); var b = textureLoad(s, px, 1, 0); var v = textureLoad(sv, px, 0).x;
  if (v < 0.5) {
    var w = 0.0; a = vec4f(0); b = vec4f(0);
    for (var j = 0; j < 8; j++) {
      let an = f32(j) * 0.785398; let q = clamp(px + vec2i(round(vec2f(cos(an), sin(an)) * u.x)), vec2i(0), Dm);
      if (textureLoad(sv, q, 0).x > 0.5) { a += textureLoad(s, q, 0, 0); b += textureLoad(s, q, 1, 0); w += 1.0; } }
    if (w > 0.0) { a /= w; b /= w; v = 1.0; } else if (u.y > 0.0) { b = vec4f(0.5, 0.5, 0.5, 0.0); }
  }
  textureStore(o, px, 0, a); textureStore(o, px, 1, b); textureStore(ov, px, vec4f(v));
}`;
const MIPD = /* wgsl */ `
@in texA s; @out texA o: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(gid.xy); let l = i32(gid.z); var a = vec4f(0);
  for (var j = 0; j < 4; j++) { a += textureLoad(s, px * 2 + vec2i(j & 1, j >> 1), l, 0) * 0.25; }
  textureStore(o, px, l, a);
}`;

const bakeEdits = (Dt) => [
  ['@compute @workgroup_size(8, 8) fn main(', FUNCS(Dt) + '@compute @workgroup_size(8, 8) fn main('],
  [
    'if (g1.w <= 0.0) { textureStore(c_oa, px, vec4f(0));',
    'if (g1.w <= 0.0) { textureStore(c_od0, px, vec4f(0)); textureStore(c_od1, px, vec4f(0)); textureStore(c_oa, px, vec4f(0));',
  ],
  ['  // contrast of the scale pattern wanders', AFTER_SCALES + '  // contrast of the scale pattern wanders'],
  [
    'let w = smoothstep(0.2, 0.8, belly + (cid - 0.5) * 0.5) * 0.75;',
    `let w = smoothstep(0.2, 0.8, belly + (cid - 0.5) * 0.5) * 0.75 * mix(1.0, (0.25 + 0.6 * smoothstep(0.35, 0.65, fbm3(p * 1.2 + 333.0))) * select(1.0, 0.2, dZone == 1.0), ${f1(Math.min(1, DETAIL.bake))});`,
  ],
  ['  crown *= mix(0.8, 1.0, en);', BEFORE_H + '  crown *= mix(0.8, 1.0, en);'],
  [
    'h += hs * energy * (1.0 - 0.7 * scar)',
    'h += hs * energy * dEn * (1.0 - 0.75 * sat(MK.scar)) * (1.0 - 0.7 * scar)',
  ],
  [
    'col *= mix(1.0, mix(1.0 - netK, 1.0, net) / (1.0 - netK * 0.45), (1.0 - scar)',
    'col *= mix(1.0, mix(1.0 - netK, 1.0, net) / (1.0 - netK * 0.45), clamp(dEn, 0.5, 1.1) * (1.0 - scar)',
  ],
  [
    '  textureStore(c_oa, px, vec4f(enc(col, cs, sad), clamp(rough, 0.1, 1.0)));',
    BEFORE_STORE + '  textureStore(c_oa, px, vec4f(enc(dCol, dCs, dSad), clamp(rough, 0.1, 1.0)));',
  ],
];
const resEdits = [
  ['@compute @workgroup_size(8, 8) fn main(', RES_FUNCS + '@compute @workgroup_size(8, 8) fn main('],
  [
    'if (g1.w <= 0.0) { textureStore(c_oa, po, vec4f(0));',
    'if (g1.w <= 0.0) { textureStore(c_od0, po, vec4f(0)); textureStore(c_od1, po, vec4f(0)); textureStore(c_oa, po, vec4f(0));',
  ],
  ['  textureStore(c_oa, po, vec4f(sqrt(', RES_BODY + '  textureStore(c_oa, po, vec4f(sqrt('],
];
const fits = (src, E) => E.every(([a]) => src.split(a).length === 2);
const apply = (src, E) => E.reduce((s, [a, b]) => s.replace(a, () => b), src);

const dropper = (g, d0, A) => () => {
  d0();
  A.destroy();
  if (g.named.c_hideD === A) delete g.named.c_hideD;
};
export function detailGpu(E, B) {
  const g = E.g,
    Dt = B.detail;
  if (!Dt) return g;
  const S = B.A.size,
    tmp = [],
    early = [];
  const sb = (d) => {
    const b = g.sbo(d.byteLength, d);
    early.push(b);
    return b;
  };
  const tx = () => g.tex(S, S, 'rgba8unorm');
  let ok = true,
    t0,
    t1,
    t2,
    t3,
    bindB,
    A,
    va,
    pd,
    sn,
    row = 0;
  const H = S >> 1,
    MIPS = 5;
  const W = Object.create(g);
  W.compute = (label, code, o) => {
    if (label === 'c_hideB') {
      const ed = bakeEdits(Dt);
      if (fits(code, ed)) code = apply(code, ed);
      else {
        ok = false;
        throw new Error('detail: bake anchors missing in hide-bake.js');
      }
    }
    if (label === 'c_hideR') {
      if (ok && fits(code, resEdits))
        return Promise.all([g.compute(label, apply(code, resEdits), o), g.compute('c_detD', DOWN)]).then(([r, d]) => {
          pd = d;
          return r;
        });
      ok = false;
      throw new Error('detail: resolve anchors missing in hide-bake.js');
    }
    return g.compute(label, code, o);
  };
  W.dispatch = (pipe, map, x, y, z) => {
    if (ok && pipe.label === 'c_hideB') {
      if (!t0) {
        t0 = tx();
        t1 = tx();
        bindB = { c_df: sb(Dt.F), c_ds: sb(Dt.SF), c_dm: sb(Dt.SD), c_dc: sb(Dt.cells), c_od0: t0, c_od1: t1 };
      }
      map = { ...map, ...bindB };
    } else if (ok && pipe.label === 'c_hideR' && t0) {
      const R = map.c_oa.h;
      t2 ||= g.tex(S, R, 'rgba8unorm');
      t3 ||= g.tex(S, R, 'rgba8unorm');
      g.dispatch(pipe, { ...map, c_id0: t0, c_id1: t1, c_od0: t2, c_od1: t3 }, x, y, z);
      g.run((e) => {
        for (const [a, b] of [
          [t2, t0],
          [t3, t1],
        ])
          e.copyTextureToTexture({ texture: a.t }, { texture: b.t, origin: [0, row] }, [S, Math.min(R, S - row)]);
      });
      row += R;
      sn = map.c_on.mip(0);
      return;
    }
    return g.dispatch(pipe, map, x, y, z);
  };
  W.spent = () => early;
  W.resolved = () => {
    if (!t2) return;
    t2.destroy();
    t3.destroy();
    A = g.tex(H, H, 'rgba8unorm', { mips: MIPS, layers: 2, label: 'c_hideD' });
    va = g.tex(H, H, 'rgba8unorm');
    tmp.push(va);
    g.dispatch(pd, { s0: t0, s1: t1, sn, o: A.mip(0), ov: va }, H / 8, H / 8);
  };
  W.spare = () => (t2 ? [t0, t1] : null);
  W.finish = async (out) => {
    if (A) {
      const [pl, pm] = await Promise.all([g.compute('c_detL', DIL), g.compute('c_detM', MIPD)]);
      const T = g.tex(H, H, 'rgba8unorm', { layers: 2 }),
        vb = g.tex(H, H, 'rgba8unorm');
      tmp.push(T, vb);
      const steps = [1, 2, 4, 8, 16, 32];
      steps.forEach((st, i) => {
        const u = g.ubo(16);
        E.device.queue.writeBuffer(u, 0, new Float32Array([st, i === steps.length - 1 ? 1 : 0, 0, 0]));
        tmp.push(u);
        const [s, sv, o, ov] = i % 2 ? [T, vb, A.mip(0), va] : [A.mip(0), va, T, vb];
        g.dispatch(pl, { s, sv, o, ov, u }, H / 8, H / 8);
      });
      for (let m = 1; m < MIPS; m++)
        g.dispatch(pm, { s: A.mip(m - 1), o: A.mip(m) }, Math.ceil((H >> m) / 8), Math.ceil((H >> m) / 8), 2);
      await E.device.queue.onSubmittedWorkDone();
      g.named.c_hideD = A;
      const d0 = out.A.destroy;
      out.A.destroy = dropper(g, d0, A);
    } else throw new Error('detail: mask atlas was not baked');
    for (const t of tmp) t.destroy();
    return out;
  };
  return W;
}
export async function withDetail(E, B, bake) {
  if (!B.detail) {
    if (DETAIL.on) throw new Error('detail: layout missing');
    return bake(E, B);
  }
  const W = detailGpu(E, B);
  return W.finish(await bake(Object.assign(Object.create(E), { g: W }), B));
}
