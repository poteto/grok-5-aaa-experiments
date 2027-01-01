import { DRAFT, flowAt } from '../field.js';
import { SHOTS, withEnds } from '../../camera.js';
import { L, POOL, poolSD } from '../../plan/ground.js';

const f = (v) => (+v).toFixed(4);

function survey() {
  const P = [],
    o = [0, 0, 0, 0];
  for (let x = POOL.x - 3; x <= POOL.x + 3; x += 0.6)
    for (let z = POOL.z - 3.6; z <= POOL.z + 3.6; z += 0.6) if (poolSD(x, z) < 0) P.push([x, z]);
  return SHOTS.filter(Boolean)
    .map(withEnds)
    .map((s) => {
      let dx = 0,
        dz = 0;
      const m = [];
      for (let t = s.t0; t < s.t1; t += 0.2)
        for (const [x, z] of P) {
          flowAt(x, L.water + 0.6, z, t, o);
          const l = Math.hypot(o[0], o[2]);
          dx += o[0] * l;
          dz += o[2] * l;
          m.push(l);
        }
      m.sort((a, b) => a - b);
      const top = m[Math.floor(m.length * 0.97)] || 0,
        l = Math.hypot(dx, dz) || 1;
      return {
        t1: s.t1,
        d: l > 1e-6 && (dx || dz) ? [dx / l, dz / l] : [-1, 0],
        k: 1 / Math.min(1, Math.max(0.3, top)),
      };
    });
}

function code(S, pond) {
  const pick = S.slice(0, -1)
    .map((s) => `if (t < ${f(s.t1)}) { return vec3f(${f(s.d[0])}, ${f(s.d[1])}, ${f(s.k)}); }`)
    .join(' ');
  const z = S[S.length - 1];
  return /* wgsl */ `
fn dfPawShot(t: f32) -> vec3f { ${pick} return vec3f(${f(z.d[0])}, ${f(z.d[1])}, ${f(z.k)}); }
fn dfPaw(p: vec2f, t: f32) -> vec2f {
  let K = animAir.dH.y; if (K <= 0.0) { return vec2f(0.0); }
  let q = vec3f(p.x, ${f(L.water + 0.6)}, p.y);
  let A = draftFlow(q, t - 0.1); let B = draftFlow(q, t - 0.7);
  let H = dfPawShot(t);
  let g = smoothstep(0.12, 0.9, max(length(A.xz), 0.75 * length(B.xz)) * H.z);
  if (g <= 0.002) { return vec2f(0.0); }
  let wd = H.xy; let wc = vec2f(-wd.y, wd.x);
  let u = dot(p, wd); let v = dot(p, wc);
  let n = tnoise4(vec2f(u * 0.32 - t * 0.28, v * 0.5));
  let n2 = tnoise(vec2f(u * 1.1 - t * 0.7, v * 1.4) + 0.37);
  let paw = smoothstep(0.62 - 0.3 * g, 0.85 - 0.25 * g, n.x * 0.75 + n2 * 0.25 + 0.08);
  let e = g * paw;
  if (e <= 0.002) { return vec2f(0.0); }
  let vc = vec3f(p.x, ${f(L.water)}, p.y) - F.camPos.xyz; let vl = max(length(vc), 0.1);
  let fp = vl / (F.proj[1][1] * F.viewport.y * 0.5);
  let el = 1.0 / max(abs(vc.y) / vl, 0.12);
  let w1 = (tnoise(vec2f(u, v) * 1.7 + t * 0.15) - 0.5) * 10.0;
  let w2 = (n2 - 0.5) * 8.0;
  var s = vec2f(0.0); var lost = 0.0;
  ${[
    [0, 0.11, 1.0, 'w1'],
    [0.5, 0.075, 0.7, 'w2'],
    [-0.6, 0.15, 0.8, '(w1 + w2) * 0.6'],
  ]
    .map(([a, lam, amp, w]) => {
      const kk = 6.2832 / lam,
        om = Math.sqrt(9.81 * kk);
      return `{ let d = wd * ${f(Math.cos(a))} + wc * ${f(Math.sin(a))}; let cc = abs(dot(d, vc.xz / vl));
    let vis = 1.0 - smoothstep(1.2, 3.2, fp * mix(1.0, el, cc * cc) * ${f(kk * 0.6)});
    s += d * (sin(dot(p, d) * ${f(kk)} - t * ${f(om)} + ${w}) * ${f(amp)} * vis); lost += (1.0 - vis) * ${f(amp)}; }`;
    })
    .join('\n  ')}
  ${pond ? 'wtrNaveVar += e * e * lost * 0.00012 * K;' : ''}
  return s * (e * 0.028 * K);
}
`;
}

export function ripplePool(o) {
  const m = o?.material;
  if (!m?.wgsl || !DRAFT.ready || m.params?.[3] > 0.5) return false;
  const re = /let gw = gustPaw\(p, t\);/g;
  if (!re.test(m.wgsl)) return false;
  const S = survey();
  if (!S.length) return false;
  const pond = m.wgsl.includes('var<private> wtrNaveVar');
  let s = m.wgsl.replace(re, 'let gw = 0.0; s += dfPaw(p, t);');
  s = pond ? s.replace('fn wtrNaveSlope(', () => code(S, true) + 'fn wtrNaveSlope(') : code(S, false) + s;
  m.wgsl = s;
  return true;
}
