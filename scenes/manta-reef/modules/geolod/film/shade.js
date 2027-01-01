const CODE = `
fn fmK(i: u32) -> vec4f { return frame.look[9u + i]; }
fn fmKey() -> vec3f { let L = frame.sunDir.xyz; return normalize(vec3f(L.x * 1.8, L.y * 0.8 + 0.3, L.z * 1.8)); }
//
fn fmLobe(p: vec3f, seed: f32) -> vec4f {
  let q = p + vec3f(seed * 1.31, seed * 0.77, seed * 2.13);
  let w = q * 6.2832 + 0.9 * sin(q.zxy * 2.7);
  let c = cos(w); let sn = sin(w);
  let h = (c.x + c.y + c.z) * 0.3333;
  return vec4f(sn, h);
}
//
fn fmScallop(r: vec3f, R: f32, seed: f32) -> vec3f {
  let a = atan2(r.z, r.x + 1e-5);
  let n = clamp(round(6.2832 * R / 0.2), 7.0, 24.0);
  let ph = a * n + 1.4 * sin(a * 3.0 + seed) + 0.7 * sin(a * 5.0 - seed * 1.7);
  let w = 0.5 + 0.5 * cos(ph);
  return vec3f(w * 2.0 - 1.0, -sin(ph), length(r.xz) / max(R, 0.05));
}
`;

const VS = `
  {
    let fm0 = fmK(0u).x;
    if (fm0 > 0.0) {
      let fmD = length(frame.camPos.xyz - o.p);
      let fmP = 2.0 * fmD * frame.resolution.w / abs(frame.proj[1][1]);
      let fmE = fmK(3u);
      //
      let fmS = fm0 * smoothstep(fmE.z, fmE.w, fmP) * (1.0 - smoothstep(0.012, 0.02, fmP)) * select(LU.y, 0.0, lbase);
      let fmOpen = smoothstep(0.5, 0.9, v.a.x) * select(1.0, smoothstep(0.5, 1.0, o.c.x / max(k_mean().x, 0.05)), o.c.w > 0.5) * smoothstep(-0.2, 0.3, cr);
      if (fmS * fmOpen > 0.0) {
        let fmC = fmK(2u);
        let fmSeed = f32(ci % 97u);
        let fmR = max(C.c.w, 0.08);
        var fmO = vec3f(0.0);
        let fmPlate = (o.sc.y > 0.25 && o.sc.y < 0.75) || tlook[ci * 2u + 1u].y > 2.0;
        if (cb > 0.0 && !fmPlate) {
          //
          let lb = fmLobe(rel / max(fmC.z, fmR * 0.5), fmSeed);
          let rad = clamp(v.t.w, 0.0, 1.0) * 0.06;
          fmO = normalize(v.n.xyz + vec3f(0.0, 1e-5, 0.0)) * (min(rad * 0.7, 0.014) * fmC.x * smoothstep(-0.3, 0.4, lb.w));
        } else if (fmPlate) {
          //
          let sc = fmScallop(rel * F, fmR, fmSeed);
          let rd = normalize(rel - ax * dot(rel, ax) + vec3f(1e-4, 0.0, 0.0));
          fmO = (ax * (sc.x * 0.012) - rd * ((0.5 - 0.5 * sc.x) * 0.03)) * (smoothstep(0.5, 1.0, sc.z) * fmC.y);
        }
        let fmQ = o.p + fmO * (fmS * fmOpen);
        o.clip = frame.viewProj * vec4f(fmQ, 1.0);
        o.p = fmQ;
      }
    }
  }
`;

const FS = `
  {
    let fmAt = p;
    let fmA = fmK(0u);
    if (fmA.x > 0.0) {
      let fmE = fmK(3u);
      let fmS = fmA.x * smoothstep(fmE.z, fmE.w, pix) * (1.0 - smoothstep(fmK(4u).x, fmK(4u).y, dist));
      if (fmS > 0.0) {
        let fmB = fmK(1u); let fmC = fmK(2u);
        let fmCc = tcol[ci].c; let fmR = max(fmCc.w, 0.08);
        let fmRel = fmAt - fmCc.xyz; let fmSeed = f32(ci % 97u);
        let fmUp = normalize(up4.xyz + vec3f(0.0, 0.8, 0.0));
        let fmKy = fmKey();
        let fmDome = normalize(fmRel + fmUp * fmR * 0.4 + vec3f(0.0, 1e-4, 0.0));
        let fmNr = 1.0 - smoothstep(0.014, 0.03, pix);
        //
        let fmBody = (smoothstep(-0.4, 0.9, dot(fmDome, fmKy)) - fmE.y) * 1.5 + clamp(dot(fmRel, fmUp) / fmR, -0.6, 0.6) * 0.6;
        //
        let fmSep = clamp((gapK - fmE.x) * 3.0, -1.3, 0.8);
        var st = 0.0;
        let fmPlate = morph.y > 2.0 || (i.sc.y > 0.25 && i.sc.y < 0.75);
        if (isBr && !fmPlate) {
          let lb = fmLobe(fmRel / max(fmC.z, fmR * 0.5), fmSeed);
          let clump = (dot(lb.xyz, fmKy) * 0.75 + (smoothstep(-0.6, 0.4, lb.w) - 0.6) * 0.9) * fmNr;
          let limb = (dot(N0, fmKy) - dot(G, fmKy)) * 0.5 * fmNr + (smoothstep(0.35, 1.0, youth) - 0.4) * 0.6;
          st = fmBody * fmA.w + fmSep * fmA.z + clump * fmA.y + limb * fmB.x + fmB.z;
        } else if (fmPlate) {
          let r3 = fmRel * F;
          let sc = fmScallop(r3, fmR, fmSeed);
          let rim = smoothstep(0.25, 0.85, sc.z);
          let tg = F * normalize(vec3f(-r3.z, 0.0, r3.x) + vec3f(1e-4, 0.0, 0.0));
          //
          let fold = saturate(0.5 + 0.5 * sc.x + 0.6 * dot(tg, fmKy) * sc.y);
          let ruf = (fold - 0.75) * 1.5 * rim * fmNr;
          let lip = (smoothstep(0.75, 1.0, sc.z) - 0.6) * 0.6;
          st = fmBody * fmA.w * 0.5 + fmSep * fmA.z + (ruf + lip) * fmB.y + fmC.w;
        } else {
          st = fmBody * fmA.w * 0.8 + fmSep * fmA.z + fmC.w;
        }
        //
        st = clamp(st, -2.0, 1.4) * fmS * (1.0 + fmB.w * smoothstep(8.0, 22.0, dist));
        //
        let fmL = log2(max(luminance(col), 1e-5) / coverMid());
        let fmHot = smoothstep(-0.5, 1.2, fmL);
        col *= exp2(st * select(select(1.0, 1.0 + 1.2 * fmHot, fmPlate), mix(1.0, 0.35, fmHot), st > 0.0));
      }
    }
  }
`;

const sub = (s, a, b) => {
  if (s.split(a).length !== 2) throw new Error('anchor ' + a);
  return s.replace(a, () => b);
};
let ready = false;
export const filmReady = () => ready;
export function filmWGSL(src) {
  try {
    let s = src;
    for (const n of ['fn coverMid()', 'let gapK', 'let youth', 'let cr = '])
      if (!s.includes(n)) throw new Error('unexpected coral shader: ' + n);
    s = sub(s, '@vertex fn vs(v: CIn) -> VO {', CODE + '@vertex fn vs(v: CIn) -> VO {');
    s = sub(s, 'if (k_dbg() > 3.5)', FS + '  if (k_dbg() > 3.5)');
    ready = true;
    return s;
  } catch (e) {
    console.warn('film form left out:', e?.message || e);
    return src;
  }
}

export function filmDense(src) {
  if (!src.includes('fn fmK(')) return src;
  try {
    let s = sub(src, 'o.s.w = occ;', VS + '  o.s.w = occ;');
    return sub(s, 'let fmAt = p;', 'let fmAt = i.la.xyz;');
  } catch (e) {
    console.warn('film form left out of dense coral:', e?.message || e);
    return src;
  }
}
