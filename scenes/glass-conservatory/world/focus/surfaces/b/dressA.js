import { tagBoards } from '../wood-boards.js';
import { clearProps } from './dressA-clear.js';

const GEN = 'dressARoom';

const WGSL = /* wgsl */ `
fn srfDressAFade(fp: f32, per: f32) -> f32 { return 1.0 - smoothstep(per * 0.25, per * 0.7, fp); }
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); let u1 = dpdx(si.uv); let u2 = dpdy(si.uv);
  let fp = max(length(d1), length(d2));
  s.roughness = 0.9; s.specular = 0.2; s.ao = si.col.a;
  if (fp <= 0.0) { return s; }
  let kind = i32(floor(si.extra.w + 0.02)); let rnd = fract(si.extra.w);
  let wear = si.extra.x; let dirt = saturate(si.extra.y); let wet = si.extra.z; let K = saturate(srfDressAK());
  let q = si.uv + vec2f(rnd * 7.1, rnd * 3.3);
  let big = tnoise4(q * 1.7); let mid = tnoise4(q * 9.0 + 0.3);
  let midK = srfDressAFade(fp, 0.02) * K;
  var alb = si.col.rgb * (0.9 + 0.2 * big.r);
  var rough = 0.9; var spec = 0.2; var sheen = 0.0; var ao = 1.0; var g = vec2f(0.0); var wetK = wet; var dK = 1.0;
  if (kind <= 1) {
    let hes = f32(kind); let per = mix(0.0025, 0.0045, hes); let p = q / per; let k = srfDressAFade(fp, per) * K;
    let c = floor(p); let u = fract(p) - 0.5; let over = fract((c.x + c.y) * 0.5) < 0.25;
    let across = select(u.y, u.x, over); let along = select(u.x, u.y, over);
    let h = (1.0 - 4.0 * across * across) * (0.75 + 0.25 * cos(along * 3.14159));
    let id = hash12(select(vec2f(c.y, 3.0), vec2f(c.x, 9.0), over));
    let slub = tnoise4(vec2f(q.x * 30.0, q.y * 3.0)).r + tnoise4(vec2f(q.x * 3.0, q.y * 30.0) + 0.5).g - 1.0;
    let amp = mix(0.15, 1.0, hes);
    alb *= 1.0 + ((h - 0.6) * 0.7 + (id - 0.5) * 0.25) * k * amp + (slub * 0.45 + (mid.r - 0.5) * 0.2) * midK * mix(0.25, 1.0, hes) + (big.b - 0.5) * 0.3 * hes;
    alb = mix(alb, mix(alb, vec3f(luma(alb)), 0.3) * 1.25, wear * 0.4 * (0.5 + big.g) * (1.0 - hes));
    let sl = -across * 0.72 * k * amp;
    g = select(vec2f(0.0, sl), vec2f(sl, 0.0), over) + (mid.rg - 0.5) * 0.3 * midK * mix(0.3, 1.0, hes);
    ao = 1.0 - (1.0 - h) * 0.35 * k * amp; rough = 0.95; spec = 0.12; sheen = 0.1;
  } else if (kind == 2) {
    let per = 0.011; let row = q.y / per + (mid.g - 0.5) * 0.8; let r = floor(row); let v = fract(row);
    let k = srfDressAFade(fp, per) * K;
    let pl = fract(q.x / (per * 0.8) + abs(v - 0.5) * 1.6 + r * 0.37);
    let h = sin(v * 3.14159) * (0.7 + 0.3 * sin(pl * 3.14159));
    alb *= (1.0 + (h - 0.6) * 0.35 * k) * (1.0 + (hash11(r) - 0.5) * 0.14 * k) * (0.85 + 0.3 * mid.r);
    g = vec2f((pl - 0.5) * 0.25, (0.5 - v) * 0.45) * k;
    ao = 1.0 - (1.0 - h) * 0.2 * k; rough = 0.7; spec = 0.3;
  } else if (kind == 4) {
    let per = 0.004; let k = srfDressAFade(fp, per) * K; let tw = sin((q.x + q.y) / per * 6.2832);
    let slub = tnoise4(vec2f(q.x * 40.0, q.y * 5.0)).r + tnoise4(vec2f(q.x * 5.0, q.y * 40.0) + 0.5).g - 1.0;
    let cr = tnoise4(vec2f(q.x * 5.0, q.y * 1.6) + 0.7); let ridge = 1.0 - abs(cr.g * 2.0 - 1.0);
    alb *= 1.0 + tw * 0.12 * k + slub * 0.15 * midK + (cr.r - 0.5) * 0.15 - 0.06 * ridge * ridge * ridge;
    alb = mix(alb, vec3f(luma(alb)) * 1.15, wear * 0.2 * big.g);
    let smear = tnoise4(vec2f(q.x * 14.0 + q.y * 3.0, q.y * 3.5)).b;
    let sm = smoothstep(0.25, 0.9, dirt + (smear - 0.5) * 0.4 + (mid.a - 0.5) * 0.25) * smoothstep(0.05, 0.3, dirt);
    alb = mix(alb, vec3f(0.062, 0.057, 0.052) * (0.85 + 0.3 * mid.g), sm * 0.45 * K);
    let wf = wet + (big.b - 0.5) * 0.5 + (mid.r - 0.5) * 0.25; let tide = smoothstep(0.38, 0.45, wf) * (1.0 - smoothstep(0.45, 0.56, wf)) * step(0.05, wet);
    alb = mix(alb, alb * vec3f(0.8, 0.78, 0.75), tide * 0.6 * K);
    g = (cr.rg - 0.5) * vec2f(0.5, 0.2) * K + (mid.rg - 0.5) * 0.2 * midK + vec2f(tw * 0.15 * k);
    rough = 0.97; spec = 0.06; sheen = 0.25;
    wetK = 0.7 * smoothstep(0.4, 0.75, wf) * step(0.05, wet); dK = 0.0;
  } else if (kind == 3) {
    alb = mix(alb, alb * vec3f(0.85, 0.72, 0.55), saturate(smoothstep(0.62, 0.8, mid.b * 0.6 + big.g * 0.5) * wear * 1.5) * K); rough = 0.8; spec = 0.3;
  } else {
    let st = tnoise4(vec2f(q.x * 60.0, q.y * 4.0)).r;
    alb *= 0.78 + 0.44 * mix(0.5, st, midK);
    alb = mix(alb, alb * vec3f(0.6, 0.5, 0.4), smoothstep(0.5, 0.75, big.a * 0.5 + mid.g * 0.6) * wear);
    g = (mid.rg - 0.5) * 0.4 * midK; rough = 0.7; spec = 0.32;
  }
  let d = smoothstep(0.35, 0.75, dirt * 0.8 + (mid.a - 0.5) * 0.6 + (big.r - 0.5) * 0.5) * step(0.01, dirt) * K * dK;
  let cv = max(abs(dot(si.n, si.v)), 0.2); let t0 = min(d * 0.5, 0.98); let gm = sqrt(cv * cv + 0.25 * (1.0 - cv * cv));
  let cov = select(1.0 - sqrt(pow(1.0 - t0, gm / cv) * (1.0 - t0)), d * 0.5, kind == 0);
  alb = mix(alb, vec3f(0.06, 0.045, 0.032), cov); sheen *= 1.0 - d;
  alb = mix(alb, wetAlbedo(alb, 0.8), wetK * 0.8); rough = mix(rough, 0.35 + 0.4 * (1.0 - dK), wetK * 0.7);
  let n = si.n; let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let T = (a2 * u1.x + a1 * u2.x) * sg; let B = (a2 * u1.y + a1 * u2.y) * sg;
  let bv = T / max(length(T), 1e-20) * g.x + B / max(length(B), 1e-20) * g.y;
  s.n = norm_safe(n - (bv - n * dot(bv, n)));
  s.albedo = max(alb, vec3f(0.0)); s.roughness = rough; s.specular = spec; s.sheen = sheen; s.ao = ao * (0.5 + 0.5 * si.col.a);
  return s;
}
`;

export default {
  materials(M, { K }) {
    M.dressASoft = {
      kind: 'custom',
      name: 'dressASoft',
      wgsl: K.wgsl + WGSL,
      tex0: M.matte?.tex0,
      noMerge: false,
      noGI: true,
    };
  },
  prepare(parts, { engine }) {
    engine.dressA = parts.filter((p) => p.gen === GEN);
    return parts.filter((p) => p.gen !== GEN);
  },
  late(parts, { engine }) {
    const mine = (engine.dressA || []).map((p) => {
      const r = p.mat === 'wood' && engine.srfWood && tagBoards(p.geometry);
      return r ? { ...p, geometry: r.geometry } : p;
    });
    engine.dressA = null;
    if (!mine.length) return parts;
    return [...clearProps(parts, mine, (engine.dressACleared = {})), ...mine];
  },
  build({ r, K }) {
    const objs = r.objects.filter((o) => o.gen === GEN);
    if (!objs.length) return null;
    const apply = () => {
      for (const o of objs) o.visible = K.get(-1) > -0.5;
    };
    apply();
    return { update: apply };
  },
};
