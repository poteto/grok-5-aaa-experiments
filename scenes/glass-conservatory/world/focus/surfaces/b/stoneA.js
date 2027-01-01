import { W, DOOR as D } from '../../../gen/arch-wing-plan.js';
import { wingRoof, clamp } from '../../../layout.js';

const A0 = '  let Q = triS(wp, si.n,',
  A1 = '  var n = Q.n; rough += Q.r;';
const D1 = 'alb *= 1.0 - 0.25 * smoothstep(0.5, 0.8, drip) * vert;',
  D2 = 'alb *= 1.0 - 0.3 * smoothstep(0.5, 0.75, drip + (0.6 - Q.c) * 0.5 - 0.05) * vert * smoothstep(2.6, 0.2, wp.y);';
const f = (v) => v.toFixed(3),
  top = (x) => wingRoof(clamp(x, W.x0, W.x1)) + 0.02;

const replaced = (x, y, z) =>
  z >= D.face - 0.3 && z <= D.face + 0.6 && y <= top(x) - 0.16 && (y > 0.06 || Math.abs(x - D.cx) > D.hw + 0.02);

export default {
  textures: [
    { name: 'stoneA', h: 'stoneA-h.jpg', m: 'stoneA-m.jpg', gain: 6, cav: 1.2 },
    { name: 'stoneADoor', h: 'stoneA-h.jpg', m: 'stoneA-door.jpg', gain: 6, cav: 1.2 },
  ],
  materials(M, { K, tex }) {
    const m = M.stone,
      s = m?.wgsl || '',
      i = s.indexOf(A0),
      L = tex.stoneA ?? 0;
    if (i < 0 || s.indexOf(A1) < i) return;
    const e = s.indexOf('\n', i);
    const pre = `
let saOn = fpx > 0.0 && gVary.x < -9.0 && srfStoneAK() > 0.0;
let saK = select(0.0, clamp(srfStoneAK(), 0.0, 1.5), saOn);
let saKeep = min(saK, 1.0) * 0.8;
var Q = Q0; var saM = vec4f(0.5); var saR = vec4f(0.5); var saA = 0.0; var saC = 0.0;
if (saOn) {
  let calm = 0.25 * min(saK, 1.0);
  Q.col = mix(Q0.col, vec3f(1.0), calm); Q.c = mix(Q0.c, 0.6, calm);
  let lod = log2(max(fpx * 900.0, 1.0)); let tp = uv * 0.9 + vec2f(rnd * 3.7, rnd * 1.9);
  let h = srfLod(tp, ${L}, lod); saM = srfLod(tp, ${L + 1}, lod);
  saR = srfLod(select(vec2f(wp.x + wp.z, wp.y), wp.xz, up) * 0.5, ${L + 1}, max(lod - 1.0, 0.0));
  let dm = srfLod(clamp(vec2f((wp.x - ${f(W.x0)}) / ${f(W.x1 - W.x0)}, (${f(top(W.x0))} - wp.y) / ${f(top(W.x0))}), vec2f(0.002), vec2f(0.998)), ${(tex.stoneADoor ?? 0) + 1}, max(lod - 2.8, 0.0));
  let hold = 0.8 + 0.4 * fract(rnd * 7.31); saA = saturate(dm.r * hold + (hold - 1.0) * 0.25); saC = dm.g;
  let gs = (h.xy - 0.5) * 0.5 * (1.0 - 0.7 * si.uv.x) * saK;
  let g3 = select(select(vec3f(gs, 0.0), vec3f(0.0, gs.y, gs.x), an.x > an.z), vec3f(gs.x, 0.0, gs.y), up);
  Q.n = norm_safe(si.n + (Q0.n - si.n) * (1.0 - 0.5 * calm) - (g3 - si.n * dot(g3, si.n)));
}
`;
    const body = `
if (saOn) {
  let a = saturate(saA + (saR.g - 0.5) * 1.4 * saA * (1.0 - saA));
  let c = saturate(saC + (saR.b - 0.5) * 2.4 * saC * (1.0 - saC));
  let t = gVary.y; let fm = gVary.w;
  let k = (1.0 + 0.11 * t) * (1.0 + 0.17 * fm) * (1.0 + 0.1 * si.uv.x) * (1.0 + (saM.r - 0.5) * 0.5);
  let m = k * (1.0 - vec3f(0.44, 0.46, 0.49) * a) * (1.0 + vec3f(-0.14, -0.119, -0.196) * c) * vec3f(1.0 + 0.04 * t, 1.0, 1.0 - 0.05 * t) * 1.2;
  let amt = saK * (1.15 + 0.4 * saturate(srfStoneAD(0))) * (1.0 - 0.4 * saturate(srfStoneAD(1)));
  alb *= max(1.0 + (m - 1.0) * amt, vec3f(0.2));
  ao *= 1.0 + min(fm, 0.0) * 0.15;
  rough = mix(rough, 0.85, a * 0.5);
}
`;
    M.stone = {
      ...m,
      wgsl:
        (s.slice(0, i) + s.slice(i, e).replace('let Q =', 'let Q0 =') + pre + s.slice(e))
          .replace(
            D1,
            () =>
              'alb *= 1.0 - mix(0.25 * smoothstep(0.5, 0.8, drip), 0.065 + 0.1 * smoothstep(0.5, 0.8, drip), saKeep) * vert;',
          )
          .replace(
            D2,
            () =>
              '{ let dd = smoothstep(0.5, 0.75, drip + (0.6 - Q.c) * 0.5 - 0.05); alb *= 1.0 - mix(0.3 * dd, 0.073 + 0.12 * dd, saKeep) * vert * smoothstep(2.6, 0.2, wp.y); }',
          )
          .replace(A1, () => body + A1) + K.wgsl,
    };
  },
  prepare(parts, { r }) {
    r.stoneA = parts.filter((p) => p.gen === 'stoneABuild');
    return parts.filter((p) => p.gen !== 'stoneABuild');
  },
  late(parts, { r }) {
    const mine = r.stoneA;
    r.stoneA = null;
    if (!mine?.length) return parts;
    return [
      ...parts.map((p) => {
        if (p.name !== 'arch-wing-stone' || !p.geometry?.index) return p;
        const P = p.geometry.position,
          I = p.geometry.index,
          keep = [];
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t] * 3,
            b = I[t + 1] * 3,
            c = I[t + 2] * 3,
            mid = (k) => (P[a + k] + P[b + k] + P[c + k]) / 3;
          if (!replaced(mid(0), mid(1), mid(2))) keep.push(I[t], I[t + 1], I[t + 2]);
        }
        return { ...p, geometry: { ...p.geometry, index: Uint32Array.from(keep) } };
      }),
      ...mine,
    ];
  },
};
