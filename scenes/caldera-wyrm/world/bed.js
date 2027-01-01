import { groundBed, loadGround } from '../lod/rock/ground/index.js';

import { v2, f } from '../engine/util.js';
import { f16 } from './maps.js';

export const BED = `@in tex w_bed;
@in ro w_snapT: array<u32>;
fn w_bedAt(p: vec2f) -> vec4f { return textureSampleLevel(w_bed, sLin, w_uv(p, w_BC, w_BS), 0.0); }
fn w_inBed(p: vec2f) -> bool { let d = abs(p - w_BC); return max(d.x, d.y) < w_BS * 0.5; }
fn w_dh(p: vec2f, b: vec4f) -> f32 {
  return clamp(physicsDeform(p, F.eye.w).dh, -b.w, 0.6) * smoothstep(0.0, 0.05, b.y);
}
fn w_snap(p: vec2f) -> vec2f { let ij = clamp(vec2i(round((p - w_BC + w_BS * 0.5) / w_BQ)), vec2i(0), vec2i(320)); return unpack2x16float(w_snapT[ij.y * 321 + ij.x]); }`;

export function sinkField(D) {
  const n = D.gL.n,
    A = D.gL.data,
    cell = D.gL.cell,
    r = D.top ? Math.round(0.7 / cell) : 1,
    out = new Float32Array(n * n),
    dist = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) dist[k] = A[k] > 0.01 ? 1e9 : 0;
  for (let k = n + 1; k < n * n - 1; k++)
    dist[k] = Math.min(dist[k], dist[k - 1] + 1, dist[k - n] + 1, dist[k - n - 1] + 1.4);
  for (let k = n * n - n - 2; k > 0; k--)
    dist[k] = Math.min(dist[k], dist[k + 1] + 1, dist[k + n] + 1, dist[k + n + 1] + 1.4);
  for (let k = 0; k < n * n; k++) {
    const t = Math.min(1, Math.max(0, (dist[k] - r * 0.5) / (r + 2)));
    out[k] = t > 0 ? (A[k] + 0.02) * t : 0;
  }
  return { out, dist };
}

loadGround();
export function makeBed(E, D) {
  return groundBed(E, D, makeBed0(E, D));
}
function makeBed0(E, D) {
  const { g, device } = E,
    G = D.gB,
    n = G.n,
    S = G.size,
    H = G.data,
    A = D.gL.data,
    { out: sink } = D.sink;
  const B = new Float32Array(n * n * 4);
  for (let k = 0; k < n * n; k++) {
    B[k * 4] = H[k];
    B[k * 4 + 1] = A[k];
    B[k * 4 + 2] = A[k] > 0.01 ? 0 : -0.05;
    B[k * 4 + 3] = sink[k];
  }
  const tex = g.tex(n, n, 'rgba32float');
  device.queue.writeTexture({ texture: tex.t }, B, { bytesPerRow: n * 16 }, [n, n]);
  const M = 321,
    q = S / 320,
    on = new Uint8Array(M * M),
    near = new Int32Array(M * M).fill(-1),
    X = (i) => G.cx - S / 2 + i * q,
    Z = (j) => G.cz - S / 2 + j * q;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) on[j * M + i] = D.gL.at(X(i), Z(j)) > 0.015 ? 1 : 0;
  for (let j = 1; j < M - 1; j++)
    for (let i = 1; i < M - 1; i++) {
      const k = j * M + i;
      if (
        on[k] ||
        on[k - 1] ||
        on[k + 1] ||
        on[k - M] ||
        on[k + M] ||
        on[k - M - 1] ||
        on[k + M + 1] ||
        on[k - M + 1] ||
        on[k + M - 1]
      )
        near[k] = k;
    }
  const cov = near.slice();
  const d2 = (k, s) => ((k % M) - (s % M)) ** 2 + (((k / M) | 0) - ((s / M) | 0)) ** 2;
  const relax = (k, o) => {
    const s = near[k + o];
    if (s >= 0 && (near[k] < 0 || d2(k, s) < d2(k, near[k]))) near[k] = s;
  };
  for (let k = M + 1; k < M * M - 1; k++) {
    relax(k, -1);
    relax(k, -M);
    relax(k, -M - 1);
    relax(k, -M + 1);
  }
  for (let k = M * M - M - 2; k > 0; k--) {
    relax(k, 1);
    relax(k, M);
    relax(k, M + 1);
    relax(k, M - 1);
  }
  const off = new Float32Array(M * M * 2);
  for (let k = 0; k < M * M; k++) {
    const s = near[k] < 0 ? k : near[k];
    off[k * 2] = ((s % M) - (k % M)) * q;
    off[k * 2 + 1] = (((s / M) | 0) - ((k / M) | 0)) * q;
  }
  const buf = g.sbo(M * M * 4, f16(off));
  const tiles = [];
  for (let tj = 0; tj < 10; tj++)
    for (let ti = 0; ti < 10; ti++) {
      let any = false;
      for (let j = 0; j <= 32 && !any; j++)
        for (let i = 0; i <= 32; i++)
          if (cov[(tj * 32 + j) * M + ti * 32 + i] >= 0) {
            any = true;
            break;
          }
      if (any) tiles.push([X(ti * 32), Z(tj * 32), q, -1]);
    }
  return {
    tiles,
    consts: `const w_BC = ${v2([G.cx, G.cz])}; const w_BS = ${f(S)}; const w_BQ = ${f(q)};\n`,
    bind: { w_bed: tex, w_snapT: buf },
    dispose() {
      tex.destroy();
      buf.destroy();
    },
  };
}
