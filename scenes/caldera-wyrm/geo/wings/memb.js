import { WING2D as D } from '../../creature/rig.js';
import { folds, drawFolds } from './folds.js';
import { ss, clamp, h16 } from './util.js';

export function findGrids(mem) {
  const S = mem.stat,
    G = mem.panels.map((P) => ({ base: P.base, nu: P.nu, nv: P.nv, si: P.si, pid: P.pid, dense: false }));
  let end = 0;
  for (const P of mem.panels) end = Math.max(end, P.base + (P.nu + 1) * (P.nv + 1));
  let i = end;
  while (i < mem.count && S[i * 8 + 6] < -0.5) i++;
  while (i < mem.count) {
    let j = i;
    while (j < mem.count && S[j * 8 + 6] >= -0.5) j++;
    const n = j - i;
    let nu = 0;
    while (i + nu + 1 < j && S[(i + nu + 1) * 8 + 4] === S[i * 8 + 4]) nu++;
    if (!(nu > 0 && n % (nu + 1) === 0)) throw new Error('unexpected membrane grid');
    G.push({
      base: i,
      nu,
      nv: n / (nu + 1) - 1,
      si: Math.round(S[i * 8 + 2]),
      pid: Math.round(S[i * 8 + 5]),
      dense: true,
    });
    i = j;
    while (i < mem.count && S[i * 8 + 6] < -0.5) i++;
  }
  return G;
}

export function findPanels(mem) {
  const grids = findGrids(mem).filter((g) => g.pid < 4);
  for (const g of grids) {
    const C1 = g.nu + 1,
      I = (g.idx = new Uint32Array(g.nu * g.nv * 6));
    let q = 0;
    for (let j = 0; j < g.nv; j++)
      for (let i = 0; i < g.nu; i++) {
        const a = g.base + j * C1 + i,
          b = a + 1,
          c = a + C1,
          d = c + 1;
        if (g.si) I.set([a, b, c, b, d, c], q);
        else I.set([a, c, b, b, c, d], q);
        q += 6;
      }
  }
  return { grids, hasDense: grids.some((g) => g.dense) };
}

export const MW = 768,
  MH = 480,
  MIPS = 5;

export function layout(mem) {
  const out = new Float32Array(MW * MH * 4),
    S = mem.stat,
    best = new Float32Array(MW * MH).fill(-1e9);
  for (const P of mem.panels) {
    if (P.si !== 0 || P.pid > 3) continue;
    const W1 = P.nu + 1;
    const tri = (a, b, c) => {
      const x0 = S[a * 8] * MW,
        y0 = S[a * 8 + 1] * MH,
        x1 = S[b * 8] * MW,
        y1 = S[b * 8 + 1] * MH,
        x2 = S[c * 8] * MW,
        y2 = S[c * 8 + 1] * MH;
      const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(den) < 1e-9) return;
      const ext = Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x0, y2 - y0), 1);
      for (
        let y = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 3);
        y <= Math.min(MH - 1, Math.ceil(Math.max(y0, y1, y2)) + 3);
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 3);
          x <= Math.min(MW - 1, Math.ceil(Math.max(x0, x1, x2)) + 3);
          x++
        ) {
          const px = x + 0.5 - x0,
            py = y + 0.5 - y0;
          let v = (px * (y2 - y0) - (x2 - x0) * py) / den,
            w = ((x1 - x0) * py - px * (y1 - y0)) / den,
            u = 1 - v - w;
          const k = y * MW + x,
            sc = Math.min(0, Math.min(u, v, w) * ext);
          if (sc <= best[k]) continue;
          best[k] = sc;
          u = Math.max(u, 0);
          v = Math.max(v, 0);
          w = Math.max(w, 0);
          const s = 1 / (u + v + w),
            o = k * 4;
          out[o] = (S[a * 8 + 3] * u + S[b * 8 + 3] * v + S[c * 8 + 3] * w) * s;
          out[o + 1] = (S[a * 8 + 4] * u + S[b * 8 + 4] * v + S[c * 8 + 4] * w) * s;
          out[o + 2] = P.pid + 1;
          out[o + 3] = (S[a * 8 + 6] * u + S[b * 8 + 6] * v + S[c * 8 + 6] * w) * s;
        }
    };
    for (let j = 0; j < P.nv; j++)
      for (let i = 0; i < P.nu; i++) {
        const a = P.base + j * W1 + i;
        tri(a, a + 1, a + W1);
        tri(a + 1, a + W1 + 1, a + W1);
      }
  }
  return out;
}

export function bakeFolds(mem) {
  const F = folds(mem),
    lay = layout(mem),
    N = MW * MH,
    full = new Float32Array(N * 16);
  const pidAt = (k) => (lay[k * 4 + 2] < 0.5 ? -1 : lay[k * 4 + 2] - 1);
  const env = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const p = pidAt(k);
    if (p < 0) continue;
    const u = lay[k * 4],
      v = lay[k * 4 + 1],
      edge = p > 2 ? Math.min(u * 0.6, 1 - u) : Math.min(u, 1 - u);
    env[k] = ss(0, 0.08, edge) * ss(0.02, 0.1, v) * ss(1, 0.9, v);
  }
  const SH = MH / 4;
  for (let tile = 0; tile < 4; tile++) {
    const open = tile < 2,
      H = new Float32Array(N);
    if (open) {
      drawFolds(F, tile, H, MW, MH, D.box[0], D.box[1], D.box[2] / MW, D.box[3] / MH, pidAt);
      for (let k = 0; k < N; k++) H[k] *= env[k];
    } else
      for (let p = 0; p < 4; p++) {
        const S = H.subarray(p * SH * MW, (p + 1) * SH * MW);
        drawFolds(F, tile, S, MW, SH, 0, 0, 11 / MW, 1.375 / SH, () => p);
        for (let j = 0; j < SH; j++) {
          const fu = (j + 0.5) / SH,
            e = ss(0, 0.12, Math.min(fu, 1 - fu));
          for (let i = 0; i < MW; i++) {
            const u = (i + 0.5) / MW;
            S[j * MW + i] *= e * ss(0.02, 0.12, u) * ss(1, 0.92, u);
          }
        }
      }
    const mx = (open ? 18 : 11) / MW,
      my = (open ? 11 : 5.5) / MH,
      rx = (open ? 0.45 : 0.6) / mx,
      ry = (open ? 0.45 : 0.2) / my,
      cs = open ? 0.08 : 0.045;
    const taps = Array.from({ length: 12 }, (_, k) => {
      const r = k & 1 ? 0.55 : 1,
        a = k * 0.5236;
      return [Math.round(Math.cos(a) * r * rx), Math.round(Math.sin(a) * r * ry)];
    });
    const at = (x, y) => H[clamp(y, 0, MH - 1) * MW + clamp(x, 0, MW - 1)];
    for (let y = 0; y < MH; y++)
      for (let x = 0; x < MW; x++) {
        const k = y * MW + x,
          o = (tile * N + k) * 4;
        let avg = 0;
        for (let t = 0; t < 12; t++) avg += at(x + taps[t][0], y + taps[t][1]);
        const cv = (H[k] - avg / 12) / cs;
        full[o] = clamp((at(x + 1, y) - at(x - 1, y)) / (2 * mx), -2, 2);
        full[o + 1] = clamp((at(x, y + 1) - at(x, y - 1)) / (2 * my), -2, 2);
        full[o + 3] = cv / (1 + Math.abs(cv) * 0.6);
      }
  }
  const out = [];
  let cur = full,
    w = MW,
    h = MH * 4;
  for (let m = 0; m < MIPS; m++) {
    const half = new Uint16Array(cur.length);
    for (let i = 0; i < cur.length; i++) if (cur[i] !== 0) half[i] = h16(cur[i]);
    out.push(half);
    if (m === MIPS - 1) break;
    const w2 = w >> 1,
      h2 = h >> 1,
      nx = new Float32Array(w2 * h2 * 4);
    for (let y = 0; y < h2; y++)
      for (let x = 0; x < w2; x++) {
        const a = (y * 2 * w + x * 2) * 4,
          b = a + w * 4;
        for (let c = 0; c < 4; c++)
          nx[(y * w2 + x) * 4 + c] = 0.25 * (cur[a + c] + cur[a + 4 + c] + cur[b + c] + cur[b + 4 + c]);
      }
    cur = nx;
    w = w2;
    h = h2;
  }
  return out;
}

const ACROSS = [0, 1, 2, 3].map((p) => {
  const a = p < 3 ? D.W : D.E,
    b =
      p < 3
        ? [(D.F[p][2][0] + D.F[p + 1][2][0]) / 2, (D.F[p][2][1] + D.F[p + 1][2][1]) / 2]
        : [D.ankle[0] + 2.5, D.ankle[1]];
  const x = b[0] - a[0],
    y = b[1] - a[1],
    l = Math.hypot(x, y);
  return [-y / l, x / l];
});

export const SHADE = {
  head: /* wgsl */ `
struct gw_K { a: vec4f, b: vec4f, c: vec4f };
@in uniform gw_k: gw_K; @in tex gw_map;
fn gw_tile(t: f32, uv: vec2f) -> vec2f {
  return vec2f(clamp(uv.x, 0.002, 0.998), (t + clamp(uv.y, 0.004, 0.996)) * 0.25);
}
fn gw_axis(p: f32) -> vec2f {
${ACROSS.map((v, i) => `  ${i < 3 ? `if (p < ${i}.5) { ` : ''}return vec2f(${v[0].toFixed(3)}, ${v[1].toFixed(3)});${i < 3 ? ' }' : ''}`).join('\n')}
}

fn gw_lit(M: vec4f, l: vec2f, gain: f32, hold: f32, on: f32) -> f32 {
  return gain * (gw_k.a.z * clamp(-dot(M.xy, l), -1.0, 1.0) + gw_k.b.x * M.w) + hold * on;
}
`,
  normal: /* wgsl */ `
  var gwS = 0.0;
  if (gw_k.a.x > 0.0 && !hem && !wdLead) {
    let gwZ = smoothstep(0.012, 0.03, fp); let gwF = 1.0 + gw_k.b.w * gwZ;
    let gwSg = select(gw_k.c.x, gw_k.c.y, side == 1);
    let gwOn = smoothstep(0.0, 0.2, min(i.s0.w, 1.0 - i.s0.w)) * smoothstep(0.05, 0.3, i.s1.x) * smoothstep(1.0, 0.85, i.s1.x);
    var gwN = vec3f(0);
    if (wdO > 0.0) {
      let M = textureSampleGrad(gw_map, skinSampClamp, gw_tile(f32(side), i.s0.xy), gx * vec2f(1, 0.25), gy * vec2f(1, 0.25));
      let k_ = wdO * (0.85 + 0.3 * slack);
      gwS += k_ * gw_lit(M, gw_axis(wdPid) * gwSg, gwF * gw_k.c.z, gw_k.b.y + 0.2 * gw_k.c.z * gwZ, gwOn);
      gwN -= (T * M.x + B * M.y) * k_;
    }
    if (wdS > 0.0) {
      let fuv = vec2f(i.s1.x, (wdPid + clamp(wdFu, 0.01, 0.99)) * 0.25);
      let M = textureSampleGrad(gw_map, skinSampClamp, gw_tile(f32(side) + 2.0, fuv), vec2f(qv.x, qu.x * 0.0625 * wdFs), vec2f(qv.y, qu.y * 0.0625 * wdFs));
      let k_ = wdS * select(1.0, smoothstep(0.5, 0.6, i.s0.w), wdBig);
      gwS += k_ * gw_lit(M, vec2f(0.3, 0.95) * gwSg, gw_k.a.w * gwF, gw_k.b.z, gwOn);
      gwN -= (Tv * M.x + Tu * M.y) * k_ * 2.5;
    }
    let gwR = (0.6 + 0.2 * gwZ) * mix(1.0, 0.6, wdO); gwS = gwR * tanh(clamp(gwS * gw_k.a.x / gwR, -4.0, 4.0));
    dn += gwN * gw_k.a.y * gw_k.a.x;
  }
`,
  post: `if (gwS != 0.0) { m.ao *= 1.0 - 0.5 * gw_k.c.z * gw_k.a.x * wdO * (1.0 - smoothstep(0.008, 0.02, fp)); } `,
  out: ` so.c = vec4f(so.c.rgb * (1.0 + gwS), so.c.a);`,
};
