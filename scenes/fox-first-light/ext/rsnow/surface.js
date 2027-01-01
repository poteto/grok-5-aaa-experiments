export const PACK_WGSL = /* wgsl */ `
// The lower half of the fraction carries the share of cast shadow, the upper half the exposed facets.
fn rs_pack(e: f32, sh: f32, moved: f32) -> f32 {
  let f = select(0.5 + saturate(e) * 0.46, 0.46 * (1.0 - saturate(sh)), sh > 0.02);
  return -(1.0 + floor(saturate(moved) * 7.0 + 0.5) + f);
}
fn rs_fr(z: f32) -> f32 { let x = -z - 1.0; return x - floor(x + 0.01); }
fn rs_unpack(z: f32) -> f32 { return saturate((rs_fr(z) - 0.5) / 0.46); }
fn rs_unshade(z: f32) -> f32 { let f = rs_fr(z); return select(0.0, saturate(1.0 - f / 0.46), f < 0.48); }
fn rs_unmoved(z: f32) -> f32 { return floor(-z - 1.0 + 0.01) / 7.0; }
`;

const FN = /* wgsl */ `
const RS_LW = vec3f(0.2126, 0.7152, 0.0722);
// Share of light left after diffusing d metres through the pack. Ice absorbs red first, so what is left turns blue.
fn rs_tr(d: f32) -> vec3f {
  let k = mix(vec3f(1.0), vec3f(2.3, 1.0, 0.5), rs_blue()) / max(rs_reach(), 0.005);
  let x = max(d, 0.0);
  return exp(-k * x) / (1.0 + 12.0 * x);
}
`;

export function surfaceCode(src, log) {
  const need = [
    'fn shade(i: VOut) -> GOut {',
    'let col = sunL + amb;',
    'var sunL = direct;',
    'let sv = sunVis(',
    'let outer = ',
    'let fvis = ',
    'let gLm = ',
    'let hz = ',
    'let keep = ',
    'var irr = ',
    'let inCav = ',
    'let skyOpen = ',
    'fn baseH(',
    'let TB = ',
  ];
  const miss = need.find((s) => !src.includes(s));
  if (miss) {
    log.push(miss);
    return src;
  }
  const out = /return gOut\(col, staticVelocity\(wp\), ng, ([^;]*), 1\.0\);/.exec(src);
  if (!out) {
    log.push('gOut');
    return src;
  }
  let code = src;
  const rep = (a, b) => {
    if (!code.includes(a)) {
      log.push(a.slice(0, 60));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  const moved = code.includes('let flmv = ') ? 'flmv' : 'saturate(max(dist01, a.a * 0.6) * 1.5)';
  const hole = code.includes('var<private> ft_in: f32') ? 'saturate(ft_in)' : '0.0';
  const amb = /setAmbientFraction\(([^;]*), col\);/.exec(code);
  if (!amb) {
    log.push('setAmbientFraction');
    return src;
  }
  rep('if (TP.feat.y > 0.0 && gvis > 0.01', 'if (ex_rsnow_data(0).x <= 0.0 && TP.feat.y > 0.0 && gvis > 0.01');
  rep('(tf * 0.7 + td * 0.6)', '(tf * 0.7 + td * 0.6 * (1.0 - saturate(ex_rsnow_data(0).x * rs_bleed())))');
  rep(
    'direct += E * optTrans(0.015, comp) *',
    'direct += (1.0 - saturate(ex_rsnow_data(0).x * rs_bleed())) * E * optTrans(0.015, comp) *',
  );
  const BODY = /* wgsl */ `
  var rsE = 0.0; var rsSh = 0.0; var rsIn = vec3f(0.0); var rsDbg = vec3f(0.0);
  {
    let rsK = ex_rsnow_data(0).x;
    let rsNear = 1.0 - smoothstep(30.0, 44.0, max(abs(p.x), abs(p.y)));
    if (rsK > 0.0 && rsNear > 0.0) {
      let rsLh = normalize(l.xz + vec2f(1e-5, 0.0));
      let rsLy = max(l.y, 0.06);
      let rsFlat = 0.6 * rsLy + 0.4 * (rsLy + 0.3) / 1.3;
      let rsSun = E * (rsFlat / PI) * alb * frame.params2.x;   // sun on open flat snow
      let rsSl = max(dot(rsSun, RS_LW), 1e-5);
      let rsHole = ${hole};
      let rsMv = ${moved};
      let rsPx = dist * 2.0 / 1080.0 / abs(frame.proj[1][1]);
      let rsNg = dot(nGeo, l);
      let rsTop = clamp((st.z * lk + stb.z * lb * 0.8) * keep / 0.07, -2.0, 2.0);
      let rsFace = clamp(-dot(gLm, rsLh) / 0.08, -2.0, 2.0);

      // ---- facets the sun reaches
      let rsRel = mix(1.0, clamp(0.6 + 0.3 * rsTop + 0.3 * rsFace, 0.1, 1.0), saturate(rs_relief()));
      // what the later shading left of the sun here, so prints and contact shade hold no glints
      let rsLeft = smoothstep(0.35, 0.75, dot(sunL, RS_LW) / rsSl);
      let rsCast = smoothstep(0.35, 0.9, outer) * smoothstep(0.3, 0.9, fvis);
      rsE = rsCast * rsLeft * rsRel * mix(1.0, rs_moved(), rsMv) * (1.0 - rsHole) * rsNear * (1.0 - 0.7 * saturate(comp));

      // cast shadow on ground the sun would otherwise reach
      rsSh = (1.0 - smoothstep(0.15, 0.7, sv.sharp)) * driftVis * rsNear * (1.0 - rsHole);

      // ---- light inside the pack
      let rsB = rsK * rs_bleed() * rsNear * (1.0 - smoothstep(0.008, 0.02, rsPx));
      if (rsB > 0.0) {
        let rsOpen = smoothstep(0.1, 1.0, sv.sharp);
        // light that has crossed little snow keeps a forward lean
        let rsFwd = 0.85 + 0.7 * pow(saturate(dot(-v, l) * 0.5 + 0.5), 6.0);
        let rsGrain = clamp(1.0 + 4.0 * dot(nSharp - nrm(gb0 + gS), normalize(vec3f(l.x, 0.8, l.z))), 0.5, 1.5);
        var rsThin = vec3f(0.0); var rsDeep = vec3f(0.0);
        let rsHere = dot(irr, RS_LW) / rsFlat;

        if (rsOpen > 0.0) {
          let lit = rsOpen * driftVis;
          // thin tips of lumps: light taken in on the sunward face crosses the tip and leaves on its lee face
          let lee = saturate(0.8 - rsHere) * smoothstep(0.2, 1.0, rsTop);
          if (keep > 0.01 && rs_crest() > 0.0 && lit > 0.0 && lee > 0.01) {
            let lod = max(log2(max(fmin * 1.5, 0.004) / (TSET / 512.0)), 0.0);
            let tq = textureSampleLevel(tMid, repSmp, (p + rsLh * 0.03) / TSET + select(vec2f(0.0), vec2f(0.43, 0.71), sel > 0.5), lod + 0.5);
            let in1 = saturate((-dot(tq.xy, rsLh) * lk * keep) / 0.08);
            let up1 = (tq.z - st.z) * lk * keep / 0.07;
            // path through the lump grows as this point sinks below the lit face
            let cr = rs_tr(0.015 + 0.02 * max(up1, 0.0)) * in1 * saturate(0.3 + up1) * lee * lit * rs_crest();
            rsThin += cr * 0.4; rsDeep += cr * 1.4;
            rsDbg.x = dot(cr, RS_LW);
          }

          // crests of drifts: just past the terminator of a convex crest, light arrives through the body of the drift.
          // Broad swells of the settled layer count with the ground under them.
          let sw = -dot(stb.xy, rsLh) * lb * keep;
          let ng2 = rsNg + 1.2 * sw;
          let left = dot(sunL, RS_LW) / rsSl;
          if (rs_drift() > 0.0 && ng2 < 0.09 && left < 0.8) {
            let e = 0.3;
            let h0 = baseH(p); let ha = baseH(p + rsLh * e); let hb = baseH(p - rsLh * e);
            let kap = (2.0 * h0 - ha - hb) / (e * e) + 0.5 * clamp(stb.z * lb * keep / 0.1, -0.5, 1.0);
            let cvx = smoothstep(0.1, 0.36, kap);
            if (cvx > 0.0) {
              let a_ = max(0.09 - ng2, 0.0);
              let R = 1.0 / clamp(kap, 0.25, 2.0);
              // For a crest of radius R the depth under the grazing ray is R a a / 2 and the chord 2 R a.
              // Light diffuses in from the whole lit layer, so the path lies between the two.
              let x = 0.01 + min(R * a_ * (0.05 + 1.0 * a_), 0.6) + hz.b * 0.25;
              let under = smoothstep(0.0, 0.04, a_);
              let shade = 1.0 - smoothstep(0.25, 0.8, left);
              let tr = rs_tr(x) * (1.0 + 12.0 * x) / (1.0 + 5.0 * x) * under * cvx * shade * rsOpen * rs_drift() * (1.0 - 0.8 * rsMv) * (1.0 - rsHole);
              // part of the light that entered here leaves further on, so the lee side cools more than it lifts
              sunL *= 1.0 - 0.4 * saturate(dot(tr, RS_LW) * 2.5) * saturate(rsB);
              rsDeep += tr * 1.9; rsThin += tr * 0.1 * saturate(1.0 - x / 0.05);
              rsDbg.y = dot(tr, RS_LW);
            }
          }

          // raised rims of prints: light that crossed the thin lip comes out cool on its shaded side
          if (rs_rim() > 0.0 && reach > 0.01 && a.r > -0.02 && fvis < 0.95) {
            let path = max(mix(c.g, cs3.g, 0.5), 0.004);
            let hid = (1.0 - fvis) * saturate(reach * 2.0);
            let lip = smoothstep(-0.02, 0.004, a.r) * (1.0 - smoothstep(0.04, 0.09, path)) * (1.0 - rsHole);
            let tr = rs_tr(path * (1.0 + comp) + 0.02) * hid * lit * lip * rs_rim();
            rsDeep += tr * 1.3;
            rsDbg.z = dot(tr, RS_LW);
          }
        }

        let rsHue = rsSun / rsSl;
        sunL += rsSun * min(rsThin, vec3f(1.5)) * rsFwd * rsGrain * rsB;
        // light that wandered far inside has lost the sun's colour to the ice
        rsIn = mix(rsHue, vec3f(1.0), 0.9) * rsSl * min(rsDeep, vec3f(0.8)) * rsGrain * rsB;
      }
    }
  }
  `;
  rep('let col = sunL + amb;', BODY + '  let col = sunL + amb + rsIn;');
  rep(amb[0], `setAmbientFraction(${amb[1]} + rsIn, col);`);
  rep(
    out[0],
    `if (rs_dbg() > 0.5 && rs_dbg() < 3.5) { gAmbientFrac = -1.0; let dv = select(select(vec3f(rsE), rsDbg * 2.0, rs_dbg() > 1.5), vec3f(outer, driftVis, hz.g), rs_dbg() > 2.5); return gOut(dv * 0.5, staticVelocity(wp), ng, 0.6, 1.0); }
  return gOut(col, staticVelocity(wp), ng, select(${out[1]}, rs_pack(rsE, rsSh, ${moved}), ex_rsnow_data(0).x > 0.0), 1.0);`,
  );
  return code + '\n' + PACK_WGSL + FN;
}
