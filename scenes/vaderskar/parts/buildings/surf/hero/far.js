import { FAR, FAR_LOOK } from './looks.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function stats(M) {
  if (M.far) return M.far;
  const mul = [0, 0, 0];
  let ao = 0,
    sh = 0,
    n = 0;
  for (let k = 0; k < M.ID.length; k += 3)
    if (M.ID[k] >= 0) {
      n++;
      for (let a = 0; a < 3; a++) mul[a] += Math.min(M.mul[k * 3 + a], 2);
      ao += M.ao[k];
      sh += M.sh[k];
    }
  n = Math.max(n, 1);
  return (M.far = { mul: mul.map((v) => v / n), ao: ao / n, sh: sh / n });
}

export function farPanels(env, near, data) {
  if (!FAR) return;
  const at = new Map();
  const rec = (M, F, kind) => {
    const key = kind + ':' + M.rec[6];
    if (at.has(key)) return at.get(key);
    const S = stats(M),
      i = data.length / 4,
      r = M.rec;
    const g = kind === 14 ? F.roof : kind === 12 ? F.gain || [1, 1, 1] : [1, 1, 1];
    data.push(...S.mul, S.ao, ...g, S.sh);
    const out = [r[0], r[1], r[2], r[3], kind, r[5], r[6], i];
    at.set(key, out);
    return out;
  };
  for (const P of env.panels) {
    const F = P.obj && FAR_LOOK[P.obj.name];
    if (!F || !P.level || P.heroMap || !(P.wall || P.roof)) continue;
    const L = near.filter((Q) => Q.obj === P.obj && Q.heroMap.rec);
    const Q = L.find((Q) => Q.kind === P.kind && dist(Q.lo, P.lo) < 0.3 && Math.abs(Q.w - P.w) < 0.3);
    if (Q) {
      env.setPanel(P.id, rec(Q.heroMap, F, 10 + Q.heroMap.kind));
      continue;
    }
    if (F.roof && P.roof) {
      const S = L.find((Q) => Q.heroMap.kind === 3);
      if (S) env.setPanel(P.id, rec(S.heroMap, F, 14));
    }
  }
}

export const FAR_WGSL = !FAR
  ? ''
  : /* wgsl */ `
fn heroFarTakes(B: vec4f, mat: u32) -> bool {
  if (B.x < 10.5 || !xMain()) { return false; }
  if (B.x < 11.5) { return mat == 1u && gMode < 2u && dot(gW - gP.o.xyz, gP.n.xyz) < 0.12; }
  if (B.x < 12.5) { return mat == 4u; }
  return mat == 5u;
}

fn heroFar(s0: BS, mat: u32, A: vec4f, B: vec4f, O: vec4f, O1: vec4f) -> BS {
  var s = s0;
  let K = heroK(); let di = u32(B.z); let fi = u32(B.w);
  let M0 = heroD(di); let E = heroD(di + 1u); let T = heroD(di + 2u);
  let F0 = heroD(fi); let F1 = heroD(fi + 1u);
  let size = xSize();
  let fp = max(length(gQx), length(gQy));
  let inset = min(vec2f(fp * 1.5 + 0.05), size * 0.3);
  let q = clamp(gQ, inset, size - inset);
  let uv = A.xy + q * A.zw;
  let a = textureSampleGrad(heroA, xClamp, uv, 0, gQx * A.zw, gQy * A.zw);
  let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
  let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
  let got = bLum(b.rgb * b.rgb) / max(bLum(M0.rgb), 1e-4);
  let w = bss(0.45, 0.7, got) * (1.0 - bss(0.1, 0.35, fp)) * K.x;
  let mul = mix(F0.rgb, a.rgb * 2.0, w);
  let add = mix(M0.rgb, b.rgb * b.rgb, w);
  let ao = mix(F0.w, r.z, w); let sh = mix(F1.w, r.w, w);
  if (B.x < 11.5) {
    var base = bSat(s.alb, O.z) * O.y;
    if (F0.r < 0.01) {
      s.alb = add * O.y * B.y; s.rough = 1.0; s.spec = 0.15; s.sheen = 0.15;
      s.sh = sh; s.ao = ao; s.n = gN;
      return s;
    }
    if (gMean.w > 0.5) { base = mix(base, bSat(gMean.rgb, O.z) * O.y, E.x); }
    var col = base * mul + add;
    if (gMean.w > 0.5) {
      let m0 = bSat(gMean.rgb, O.z) * O.y;
      let now = m0 * heroD(di + 3u).rgb + heroD(di + 6u).rgb; let was = m0 * heroD(di + 4u).rgb + heroD(di + 5u).rgb;
      col *= clamp(was / max(now, vec3f(1e-4)), vec3f(0.6), vec3f(1.6));
    }
    s.alb = max(col, vec3f(0.0)) * B.y * T.rgb;
    s.sh = mix(s.sh, 1.0, E.z) * sh; s.ao = mix(s.ao, 1.0, E.z) * ao; gAOv = mix(gAOv, 1.0, E.z);
    s.n = normalize(mix(s.n, gP.n.xyz, E.y));
    s.rough = max(s.rough, 0.9); s.spec = min(s.spec, 0.4);
  } else if (B.x < 12.5) {
    let dn = heroN(gQ * vec2f(0.5, 0.8) + 3.0, gQx * vec2f(0.5, 0.8), gQy * vec2f(0.5, 0.8));
    let drift = mix(vec3f(1.12, 0.9, 0.8), vec3f(0.9, 1.08, 1.18), dn.z) * (0.85 + 0.3 * dn.x);
    s.alb = max(s.alb * mul + add * mix(drift, vec3f(1.0), w), vec3f(0.0)) * O1.w * K.w * B.y * T.rgb * F1.rgb;
    let fl = T.w;
    s.ao = mix(s.ao, 0.95, fl) * ao; gAOv = mix(gAOv, 1.0, fl * 0.6); s.spec *= 1.0 - fl;
    s.n = normalize(mix(s.n, gP.n.xyz, fl * 0.4));
    s.rough = 0.85;
  } else {
    var col = add * B.y * T.rgb;
    if (B.x > 13.5) { col = F1.rgb * (clamp(add / max(M0.rgb, vec3f(1e-3)), vec3f(0.8), vec3f(1.2)) * 0.7 + 0.3); }
    s.alb = col * K.z;
    s.rough = 0.68; s.metal = 0.0; s.spec = 0.35; s.ao = ao; s.sh = 1.0;
    s.n = normalize(mix(gN, gP.n.xyz, 0.75));
    if (gMode == 2u) { s.n = gN; if (gAux > 0.5) { s.alb *= 0.7; s.ao = 0.8; } }
  }
  return s;
}
`;
