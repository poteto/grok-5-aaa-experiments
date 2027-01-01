import { lightFn, lightHead } from './shade.js';

const f = (x) => (+x).toFixed(6);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

const h2f = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 5.96e-8 : s * (1 + m / 1024) * 2 ** (e - 15);
};
function rgb9e5(r, g, b) {
  const M = 65408;
  r = Math.min(M, Math.max(0, r));
  g = Math.min(M, Math.max(0, g));
  b = Math.min(M, Math.max(0, b));
  const m = Math.max(r, g, b);
  if (m < 1e-8) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16,
    d = 2 ** (e - 24);
  if (Math.floor(m / d + 0.5) === 512) {
    d *= 2;
    e++;
  }
  return (Math.floor(r / d + 0.5) | (Math.floor(g / d + 0.5) << 9) | (Math.floor(b / d + 0.5) << 18) | (e << 27)) >>> 0;
}
const q8 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);

export function table(A, air) {
  const [nx, ny, nz] = A.n,
    n = nx * ny * nz,
    N = [nx >> 1, ny >> 1, nz >> 1],
    m = N[0] * N[1] * N[2],
    T = new Uint32Array(m * 3);
  for (let z = 0; z < N[2]; z++)
    for (let y = 0; y < N[1]; y++)
      for (let x = 0; x < N[0]; x++) {
        const s = new Float64Array(10);
        for (let c = 0; c < 8; c++) {
          const i = ((z * 2 + (c >> 2)) * ny + y * 2 + ((c >> 1) & 1)) * nx + x * 2 + (c & 1);
          for (let k = 0; k < 4; k++) s[k] += h2f(air[(3 * n + i) * 4 + k]) / 8;
          for (let k = 0; k < 3; k++) {
            s[4 + k] += h2f(air[(4 * n + i) * 4 + k]) / 8;
            s[7 + k] += h2f(air[(n + i) * 4 + k]) / 8;
          }
        }
        const o = (z * N[1] + y) * N[0] + x;
        T[o] = (q8(s[0]) | (q8(s[1]) << 8) | (q8(s[2]) << 16) | (q8(s[3]) << 24)) >>> 0;
        T[m + o] = rgb9e5(s[4], s[5], s[6]);
        T[2 * m + o] = rgb9e5(s[7], s[8], s[9]);
      }
  return { N, T };
}

export function splice(E, info, M, o, tab) {
  if (!E.has('fn lampE(')) return false;
  const A = M.air;
  if (E.has('var E = vec3f(0); var hot = 0.0;') && E.has('textureStore(o2, c,')) {
    const [nx, ny, nz] = tab.N,
      m = nx * ny * nz,
      cs = A.n.map((v, k) => (v * A.cs[k]) / tab.N[k]);
    const gain = o.live ? `${f(M.out)} * u.amb.x` : f(M.out * o.steam);
    const g = o.live ? 'u.amb.y' : f(o.g),
      gb = o.live ? 'u.amb.z' : f(o.gb);
    E.before(
      '@compute @workgroup_size(4, 4, 4) fn main(',
      `
const gkT = array<u32, ${m * 3}>(${Array.from(tab.T, (v) => v + 'u').join(',')});
fn gkE9(w: u32) -> vec3f {
  return vec3f(f32(w & 511u), f32((w >> 9u) & 511u), f32((w >> 18u) & 511u)) * exp2(f32(w >> 27u) - 24.0);
}
fn gkSs(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
${lightHead}
${lightFn(A.lights).replace(/\bss\(/g, 'gkSs(')}
//
fn gkPh(c: f32) -> f32 { return mix(hg(c, ${g}), hg(c, -0.2), ${gb}); }
//
fn gkMs(o: f32) -> f32 { return (exp(-o) + 0.5 * exp(-o * 0.4) + 0.25 * exp(-o * 0.16)) / 1.75; }
//
fn gkAirAt(p: vec3f) -> vec3f {
  let g = clamp((p - ${v3(A.lo)}) / ${v3(cs)} - 0.5, vec3f(0), ${v3([nx - 1.001, ny - 1.001, nz - 1.001])});
  let b = vec3u(g); let t = fract(g); var vis = vec4f(0); var rest = vec3f(0); var ind = vec3f(0);
  for (var c = 0u; c < 8u; c++) {
    let k = vec3u(c & 1u, (c >> 1u) & 1u, c >> 2u); let w3 = select(1.0 - t, t, k == vec3u(1u));
    let w = w3.x * w3.y * w3.z;
    let q = b + k; let i = (q.z * ${ny}u + q.y) * ${nx}u + q.x;
    vis += unpack4x8unorm(gkT[i]) * w; rest += gkE9(gkT[i + ${m}u]) * w; ind += gkE9(gkT[i + ${2 * m}u]) * w;
  }
  let vd = normalize(p - u.eye.xyz); let up = gkMs(od(p, vec3f(0, 1, 0), 0.4, 2));
  var e = rest * up * gkPh(dot(vd, ${v3(A.dir)})) + ind * up;
  //
  ${A.lights.map((l, k) => `{ let L = gkL${k}(p); let d = L.E * vis[${k}]; if (d.g + d.r > 0.01) { e += d * gkMs(od(p, L.l, min(L.d, 0.8), ${k < 2 ? 4 : 2})) * gkPh(dot(vd, L.l)); } }`).join('\n  ')}
  return e * (4.0 * PI);
}
`,
    );
    E.cut(
      'if (u.x3.z > 0.5) { for (var i = 0;',
      'if (u.env.x > 0.0',
      `E = gkAirAt(p) * ${gain};
    `,
    );
    return true;
  }
  if (E.has('var inc = u.amb.rgb * (oc.x / PI)') && E.has('let alb2 = alb *')) {
    E.rep(
      /let kd = select\(normalize\(u\.kp\.xyz - \(ORG \+ SIZE \* 0\.5\)\), u\.x5\.xyz, u\.x3\.z > 0\.5\);/,
      `let kd = ${v3(A.dir)};`,
    );
    const m = /sca \*= (u\.x3\.y \* [^;]*);/.exec(E.code);
    E.cut(
      'var inc = u.amb.rgb * (oc.x / PI)',
      'sca = alb2 * inc;',
      `var inc = lq.rgb / (4.0 * PI)${m ? ` / max(${m[1]}, 1e-3)` : ''};
        let alb2 = alb;
        `,
    );
    return true;
  }
  return false;
}
