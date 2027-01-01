import { L } from '../../../layout.js';
import { splice, wrapB, f4 } from '../bkit.js';

const TILE = 1.3;
const HELP = (l) => /* wgsl */ `
struct SrfRockAS { g: vec3f, h: vec2f, m: vec3f };

fn srfRockASide(h: f32, y: f32, d: f32, k: f32) -> vec2f { return vec2f(h, y - k * d); }
fn srfRockAS3(p: vec3f, n: vec3f, dx: vec3f, dy: vec3f, o: vec2f) -> SrfRockAS {
  var w = pow(abs(n) * vec3f(1.0, 0.72, 1.0) + 1e-4, vec3f(10.0)); w /= (w.x + w.y + w.z);
  w = max(w - 0.08, vec3f(0.0)); w /= (w.x + w.y + w.z);
  var r: SrfRockAS;
  let kx = 0.6 * sign(n.x); let kz = 0.6 * sign(n.z);
  if (w.x > 0.0) {
    let q = srfRockASide(p.z, p.y, p.x, kx) + o; let ex = srfRockASide(dx.z, dx.y, dx.x, kx);
    let ey = srfRockASide(dy.z, dy.y, dy.x, kx);
    let a = srfAt(q, ${l}, ex, ey); r.g += vec3f(-(a.y - 0.5) * kx, a.y - 0.5, a.x - 0.5) * w.x; r.h += a.zw * w.x;
    r.m += srfAt(q, ${l + 1}, ex, ey).rgb * w.x;
  }
  if (w.y > 0.0) {
    let q = p.xz + o + 0.37; let a = srfAt(q, ${l}, dx.xz, dy.xz); r.g += vec3f(a.x - 0.5, 0.0, a.y - 0.5) * w.y;
    r.h += a.zw * w.y; r.m += srfAt(q, ${l + 1}, dx.xz, dy.xz).rgb * w.y;
  }
  if (w.z > 0.0) {
    let q = srfRockASide(p.x, p.y, p.z, kz) + o + 0.71; let ex = srfRockASide(dx.x, dx.y, dx.z, kz);
    let ey = srfRockASide(dy.x, dy.y, dy.z, kz);
    let a = srfAt(q, ${l}, ex, ey); r.g += vec3f(a.x - 0.5, a.y - 0.5, -(a.y - 0.5) * kz) * w.z; r.h += a.zw * w.z;
    r.m += srfAt(q, ${l + 1}, ex, ey).rgb * w.z;
  }
  r.g = (r.g - n * dot(r.g, n)) * 2.0; return r;
}
const srfRockAWater = ${f4(L.water)};
const srfRockADip = vec2f(0.1, -0.13);

fn srfRockAE(mu: f32, r: f32) -> f32 {
  let m = 1.0 - mu;
  return (1.0 + r * m * (0.0571085289 + m * (0.491881867 + m * (-0.332181442 + m * 0.0714429953)))) / (1.0 + 0.2877934 * r);
}
fn srfRockAEon(n: vec3f, v: vec3f, l: vec3f, r: f32, rho: f32) -> f32 {
  let mi = max(dot(n, l), 0.02); let mo = max(dot(n, v), 0.02); let s = dot(l, v) - mi * mo;
  let st = select(s, s / max(mi, mo), s > 0.0); let A = 1.0 / (1.0 + 0.2877934 * r);
  let avg = A * (1.0 + 0.0724882 * r); let ms = rho * avg / (1.0 - rho * (1.0 - avg));
  return A * (1.0 + r * st) + ms * max(1e-6, 1.0 - srfRockAE(mo, r)) * max(1e-6, 1.0 - srfRockAE(mi, r)) / max(1e-6, 1.0 - avg);
}
`;

const BODY = (l) => /* wgsl */ `
let raOn = gVary.x < -0.5 && gVary.x > -2.5;
let raK = select(0.0, clamp(srfRockAK(), 0.0, 1.5), raOn);
var raBand = 0.0; var raLam = 0.0;
let raP = wp / ${f4(TILE)}; let raDx = dpdx(raP); let raDy = dpdy(raP);
var raN = si.n; var raRel = 0.0; var raSh = 0.0; var raF = 0.0;
if (raK > 0.0) {
  raF = max(1.15 + srfRockAD(5), 0.0) * min(raK, 1.0);
  let raG = max(1.15 + srfRockAD(6), 0.0) * min(raK, 1.0);
  let ro = vec2f(rnd * 3.7, rnd * 8.3);
  let F3 = srfRockAS3(raP, si.n, raDx, raDy, ro);
  let g3 = F3.g * (1.8 * raF);
  raN = norm_safe(si.n - g3);
  raRel = clamp(dot(-g3, normalize(vec3f(0.35, 1.0, -0.3))), -0.6, 0.6);
  let crack = F3.m.b * min(raF, 1.5);
  let tone = (F3.m.r - 0.5) * raF; let grit = (F3.m.g - 0.5) * raG;
  alb *= clamp(1.0 + tone * 1.1 + grit * 0.9 + raRel * 0.55 + (F3.h.x - 0.5) * 0.6 * raF, 0.4, 1.8) * (1.0 + 0.012 * min(raF, 1.5)) * (1.0 - 0.45 * crack);
  alb *= 1.0 + vec3f(0.25, 0.0, -0.25) * clamp(tone, -0.4, 0.4);
  ao *= clamp(1.0 + (F3.h.y - 0.62) * 1.2 * raF - crack * 0.3, 0.5, 1.15);
  raSh = saturate((0.6 - F3.h.y) * 1.5) * 0.35 * min(raF, 1.0);
  let fresh = saturate(-gVary.x - 1.0); let cav = saturate(gVary.w); let edge = saturate(gVary.y);
  let side = 1.0 - smoothstep(0.55, 0.85, abs(si.n.y));
  let along = wp.x * 0.8 - wp.z * 0.6;
  let bh = wp.y - dot(wp.xz, srfRockADip) + (A.g - 0.5) * 0.03 + rnd * 3.0;
  let l1 = tnoise(vec2f(along * 0.7 + rnd, bh * 6.0)); let l2 = tnoise(vec2f(along * 1.6, bh * 17.0 + 0.3));
  let gate = smoothstep(0.3, 0.65, tnoise(vec2f(along * 0.6 + 0.4, bh * 2.5)));
  raLam = ((l1 - 0.5) * 1.6 + (l2 - 0.5) * 0.8 * fine) * side * (0.35 + 0.65 * gate) * max(1.0 + srfRockAD(1), 0.0) * raK;
  alb *= max(1.0 + raLam * 0.28, 0.6);
  alb *= 1.0 + (edge * 0.16 - cav * 0.22) * (1.0 + srfRockAD(4)) * raK;
  let aw = wp.y - srfRockAWater + (B.r - 0.5) * 0.05;
  let pond = saturate(-gVary.z);
  raBand = pond * (1.0 - smoothstep(0.05, 0.1, aw)) * min(raK, 1.0);
  alb *= 1.0 - 0.25 * raBand - 0.06 * pond * (1.0 - smoothstep(0.08, 0.2, aw)) * min(raK, 1.0);
  wet = max(wet, raBand * 0.8);
  hold += (0.1 - side * 0.06 * (1.0 - cav)) * raK;
  alb *= vec3f(1.06, 1.055, 1.165) * (1.19 + srfRockAD(0));
}
`;

const POST = /* wgsl */ `
if (raK > 0.0) {
  let kk = min(raK, 1.0); let cav = saturate(gVary.w);
  n = norm_safe(mix(n, raN + (n - si.n) * 0.5, 1.0 - mk * 0.6) + vec3f(0.0, raLam * 0.15, 0.0));
  rough = max(rough, mix(0.85, 0.6, raBand) * kk); spec *= mix(1.0, 0.7, (1.0 - raBand) * kk) * (1.0 - 0.6 * cav);
  s.model = vec4f(0.0, 0.0, clamp(mix(-0.6 - 0.3 * mk - 0.4 * cav, -0.2, raBand) + srfRockAD(3), -1.0, 1.0) * kk, 6.0);
  let e = clamp(srfRockAEon(n, si.v, F.sunDir.xyz, 0.6, 0.3), 0.6, 1.15);
  let lift = 1.0 + 0.12 * kk;
  alb *= lift;
  s.aux = vec4f(saturate(1.0 - mix(1.0, e, 0.6 * kk) / lift + cav * 0.3 * kk + raSh), 1.0 / lift - 1.0 + raRel * 0.35 * (1.0 - mk), -0.5 * cav * kk, 2.0);
}
`;

const MOSS = /* wgsl */ `
if (gVary.x < -3.0 && gVary.w > 0.0 && srfRockAK() > 0.0) {
  let kk = min(srfRockAK(), 1.0); let th = saturate(gVary.y * 1.6); let id = gVary.w;
  let hue = mix(vec3f(0.92, 1.0, 1.05), vec3f(1.12, 1.02, 0.88), id);
  let val = mix(0.8, 1.15, th) * (0.92 + 0.16 * fract(id * 7.31));
  var c = s.albedo * hue * val;
  c = mix(c, c * vec3f(1.1, 0.9, 0.8), (1.0 - th) * 0.5);
  s.albedo = mix(s.albedo, c * (1.15 + srfRockAD(2)), kk);
  s.sheen = 0.12 * kk;
}
`;

export default {
  textures: [{ name: 'rockA', h: 'rockA-h.jpg', m: 'rockA-m.jpg', gain: 24, cav: 1.4 }],
  materials(M, ctx) {
    const m = M.rock,
      l = ctx.tex?.rockA ?? 0;
    if (m?.wgsl) {
      let r = splice(m, '  var n = Q.n; rough += Q.r;', BODY(l), ctx.K.wgsl + HELP(l));
      if (r !== m) M.rock = splice(r, '  s.albedo = max(alb, vec3f(0.0));', POST);
    }
    if (M.bark?.wgsl?.includes('fn srfRockMossAt(')) M.bark = wrapB(M.bark, MOSS, ctx.K.wgsl, 'srfRockA');
  },
  prepare(parts, ctx) {
    const mine = parts.filter((p) => p.gen === 'rockABaked');
    if (!mine.length) return parts;
    ctx.engine.rockAParts = mine;
    return parts.filter((p) => p.gen !== 'rockABaked');
  },
  async late(parts, ctx) {
    if (ctx.opts?.draft) return parts;
    const mine = ctx.engine.rockAParts || [];
    delete ctx.engine.rockAParts;
    const M = mine[0]?.rockA;
    if (!M) return parts;
    const rock = parts.find((p) => p.name === 'ground-rock' && p.geometry?.index),
      cush = parts.find((p) => p.mat === 'bark' && /cushion/.test(p.name || '') && p.geometry?.index && !p.instances);
    const swap = new Map(),
      cut = (p, D) => {
        if (!p || !D) return false;
        const g = p.geometry,
          I = g.index,
          R = D.v;
        if (g.position.length !== D.n * 3) return false;
        const X = new Uint8Array(D.n);
        for (let i = 0; i < R.length; i += 2) X.fill(1, R[i], R[i] + R[i + 1]);
        const out = new Uint32Array(I.length);
        let n = 0;
        for (let t = 0; t < I.length; t += 3)
          if (!X[I[t]]) {
            out[n++] = I[t];
            out[n++] = I[t + 1];
            out[n++] = I[t + 2];
          }
        swap.set(p, { ...p, geometry: { ...g, index: out.slice(0, n) } });
        return true;
      };
    if (!cut(rock, M.rock) || (M.cush && !cut(cush, M.cush))) return parts;
    for (const [name, x, z, d] of M.moved)
      for (const p of parts) {
        if (p.name !== name || !p.instances || p.rig) continue;
        const A = p.instances;
        for (let i = 0; i < A.length; i += 16)
          if (A[i + 3] === x && A[i + 11] === z) {
            let q = swap.get(p);
            if (!q) swap.set(p, (q = { ...p, instances: A.slice() }));
            q.instances[i + 7] += d;
            break;
          }
      }
    ctx.engine.rockA = M.stats;
    return parts
      .map((p) => swap.get(p) || p)
      .concat(mine.map(({ rockA, ...p }) => ({ ...p, gen: p.mat === 'rock' ? rock.gen : cush.gen })));
  },
};
