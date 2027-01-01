import { rng } from './util.js';
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export function rubble(N = 512) {
  const r = rng(417),
    H = new Float32Array(N * N),
    T = new Float32Array(N * N).fill(-1),
    M = N - 1;
  const layers = [
    [50, 40, 1.0],
    [160, 24, 0.85],
    [450, 14, 0.7],
    [700, 8, 0.5],
  ];
  for (const [cnt, rad, amp] of layers)
    for (let s = 0; s < cnt; s++) {
      const cx = r() * N,
        cy = r() * N,
        R = rad * r.range(0.6, 1.35),
        sides = 4 + ((r() * 2) | 0),
        a0 = r() * 6.28,
        el = r.range(0.6, 1);
      const pl = [];
      for (let i = 0; i < sides; i++) {
        const a = a0 + ((i + r.range(-0.25, 0.25)) / sides) * 6.283;
        pl.push([Math.cos(a), Math.sin(a), R * r.range(0.7, 1.05)]);
      }
      const tx = r.g() * 0.5,
        ty = r.g() * 0.5,
        top = r.range(0.5, 1) * R * 0.9 * (0.6 + amp * 0.4),
        bev = r.range(3, 5);
      const q = r(),
        tone = q < 0.15 ? r.range(-1.3, -0.6) : q > 0.8 ? r.range(0.6, 1.3) : r.g() * 0.5;
      const ca = Math.cos(a0),
        sa = Math.sin(a0),
        m = Math.ceil(R * 1.5);
      const base = H[((cy | 0) & M) * N + ((cx | 0) & M)] * 0.75;
      for (let j = -m; j <= m; j++)
        for (let i = -m; i <= m; i++) {
          const lx = i * ca + j * sa,
            ly = (-i * sa + j * ca) / el;
          let d = 1e9;
          for (let e = 0; e < sides; e++) {
            const P = pl[e],
              v = P[2] - (lx * P[0] + ly * P[1]);
            if (v < d) d = v;
          }
          if (d <= 0) continue;
          const h = base + Math.min(top + tx * i + ty * j, d * bev + top * 0.2);
          const k = (((cy | 0) + j) & M) * N + (((cx | 0) + i) & M);
          if (h > H[k]) {
            H[k] = h;
            T[k] = tone;
          }
        }
    }
  const B = new Float32Array(N * N),
    Tmp = new Float32Array(N * N),
    rad = 40;
  for (let y = 0; y < N; y++) {
    let s = 0;
    for (let i = -rad; i <= rad; i++) s += H[y * N + (i & M)];
    for (let x = 0; x < N; x++) {
      Tmp[y * N + x] = s / (2 * rad + 1);
      s += H[y * N + ((x + rad + 1) & M)] - H[y * N + ((x - rad) & M)];
    }
  }
  for (let x = 0; x < N; x++) {
    let s = 0;
    for (let i = -rad; i <= rad; i++) s += Tmp[(i & M) * N + x];
    for (let y = 0; y < N; y++) {
      B[y * N + x] = s / (2 * rad + 1);
      s += Tmp[((y + rad + 1) & M) * N + x] - Tmp[((y - rad) & M) * N + x];
    }
  }
  let sd = 0;
  for (let k = 0; k < N * N; k++) {
    H[k] -= B[k];
    sd += H[k] * H[k];
  }
  sd = Math.sqrt(sd / (N * N)) || 1;
  const D = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        dx = (H[y * N + ((x + 1) & M)] - H[y * N + ((x - 1) & M)]) * 0.5,
        dy = (H[((y + 1) & M) * N + x] - H[((y - 1) & M) * N + x]) * 0.5;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 0.8);
      D[k * 4] = u8(0.5 - dx * l * 0.5);
      D[k * 4 + 1] = u8(0.5 - dy * l * 0.5);
      D[k * 4 + 2] = u8(0.5 + T[k] * 0.3);
      D[k * 4 + 3] = u8(0.5 + (H[k] / sd) * 0.22);
    }
  return { w: N, h: N, data: D, repeat: true };
}
export function mottle(N = 256) {
  const r = rng(93),
    M = N - 1,
    ch = [0, 1, 2, 3].map(() => new Float32Array(N * N));
  const oct = (A, C, amp) => {
    const V = Float32Array.from({ length: C * C }, () => r() * 2 - 1);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * C,
          fy = (y / N) * C,
          i = fx | 0,
          j = fy | 0;
        let u = fx - i,
          v = fy - j;
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const i2 = (i + 1) % C,
          j2 = (j + 1) % C,
          a = V[j * C + i] + (V[j * C + i2] - V[j * C + i]) * u,
          b = V[j2 * C + i] + (V[j2 * C + i2] - V[j2 * C + i]) * u;
        A[y * N + x] += (a + (b - a) * v) * amp;
      }
  };
  oct(ch[0], 4, 0.6);
  oct(ch[0], 8, 0.4);
  oct(ch[0], 16, 0.2);
  oct(ch[1], 12, 0.5);
  oct(ch[1], 24, 0.4);
  oct(ch[1], 48, 0.3);
  oct(ch[2], 64, 0.6);
  oct(ch[2], 128, 0.5);
  for (let s = 0; s < 900; s++) {
    const cx = r() * N,
      cy = r() * N,
      R = r.range(1.5, 4),
      v = r.range(-1, 1.2);
    for (let j = -4; j <= 4; j++)
      for (let i = -4; i <= 4; i++) {
        const d = (i * i + j * j) / (R * R);
        if (d < 1) ch[2][(((cy | 0) + j) & M) * N + (((cx | 0) + i) & M)] += v * (1 - d);
      }
  }
  for (let c = 0; c < 3; c++) {
    let sd = 0;
    for (const v of ch[c]) sd += v * v;
    sd = Math.sqrt(sd / (N * N));
    for (let k = 0; k < N * N; k++) ch[c][k] /= sd;
  }
  const D = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    for (let c = 0; c < 3; c++) D[k * 4 + c] = u8(0.5 + ch[c][k] * 0.2);
    D[k * 4 + 3] = 255;
  }
  return { w: N, h: N, data: D, repeat: true };
}
export function material({ turf = [0.11, 0.105, 0.05], bump = 1.1 } = {}) {
  const f = (v) => v.toFixed(4);
  return `
@group(1) @binding(8) var tlRubble: texture_2d<f32>;
@group(1) @binding(9) var tlMottle: texture_2d<f32>;
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  let A = I.aux;
  if (A.x + A.y + A.z < 0.01) { return O; }
  let c1 = cross(I.dy, I.gn); let c2 = cross(I.gn, I.dx);
  let T = c1 * I.ux.x + c2 * I.uy.x; let B = c1 * I.ux.y + c2 * I.uy.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
  let Tw = T * im; let Bw = B * im;
  let m1 = textureSampleGrad(tlMottle, fRep, I.uv * 0.045, I.ux * 0.045, I.uy * 0.045);
  let m2 = textureSampleGrad(tlMottle, fRep, I.uv * 0.21 + vec2f(0.37, 0.61), I.ux * 0.21, I.uy * 0.21);
  let broad = (m1.r - 0.5) * 5.0; let mid = (m1.g - 0.5) * 3.0 + (m2.r - 0.5) * 2.5; let fine = (m2.b - 0.5) * 5.0;
  // rubble at two sizes: coarse where aux.x is high
  let s1 = 0.08; let s2 = 0.17;
  let r1 = textureSampleGrad(tlRubble, fRep, I.uv * s1, I.ux * s1, I.uy * s1);
  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let r2 = textureSampleGrad(tlRubble, fRep, rot * I.uv * s2 + vec2f(0.3, 0.7), rot * I.ux * s2, rot * I.uy * s2);
  let coarse = saturate((A.x - 0.3) / 0.7 + broad * 0.15);
  let R = mix(r2, r1, coarse);
  let n1 = (r1.rg - 0.5) * 2.0; let n2r = (r2.rg - 0.5) * 2.0; let n2 = transpose(rot) * n2r;
  let nn = mix(n2, n1, coarse);
  let hgt = (R.a - 0.5) * 4.5; let tone = (R.b - 0.5) * 3.3;
  let gap = smoothstep(-1.6, 0.4, hgt);
  var c = I.albedo * max(0.3, (1.0 + tone * 0.25 + broad * 0.1 + mid * 0.08) * mix(0.55, 1.1, gap));
  // growth fills the gaps between stones first
  let turfC = vec3f(${f(turf[0])}, ${f(turf[1])}, ${f(turf[2])});
  let gr = smoothstep(0.5, 0.62, A.w + mid * 0.16 - hgt * 0.16 + fine * 0.06) * 0.9;
  let tc = turfC * max(0.4, 1.0 + mid * 0.15 + fine * 0.18);
  c = mix(c, tc, gr);
  var bumpK = ${f(bump)} * (1.0 - gr * 0.5);
  var cav = mix(0.7, 1.0, gap);
  let dn = Tw * nn.x + Bw * nn.y;
  O.albedo = c;
  O.n = normalize(I.n + dn * bumpK);
  O.cav = I.cav * cav;
  O.rough = 0.95;
  return O;
}`;
}
