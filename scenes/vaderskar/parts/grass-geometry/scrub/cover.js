const NC = 256,
  D0 = 8,
  PW = 1.2,
  KMIN = 8,
  FAR = 200;

const keepAt = (n) => D0 * Math.pow(NC / n, 1 / PW);

export const LODS = [
  [256, 8, keepAt(128)],
  [128, 8, keepAt(64)],
  [64, 6, keepAt(32)],
  [32, 4, keepAt(16)],
  [16, 4, keepAt(8)],
  [8, 4, FAR],
  [0, 3, 1e9],
];
export const lodVerts = (l, cards = true) => (cards ? l[0] * 6 : 0) + l[1] * l[1] * 6;

export function lodIndex(l, cards = true) {
  const ns = l[1],
    nmat = ns * ns * 6,
    out = [];
  const at = (x, y) => {
    const cx = Math.min(x, ns - 1),
      cy = Math.min(y, ns - 1);
    return (
      (cy * ns + cx) * 6 +
      [
        [0, 1],
        [5, 2],
      ][y - cy][x - cx]
    );
  };
  for (let y = 0; y < ns; y++)
    for (let x = 0; x < ns; x++) {
      const a = at(x, y),
        b = at(x + 1, y),
        c = at(x + 1, y + 1),
        d = at(x, y + 1);
      out.push(a, b, c, a, c, d);
    }
  if (cards)
    for (let i = 0; i < l[0]; i++) {
      const a = nmat + i * 6;
      out.push(a, a + 1, a + 2, a, a + 2, a + 5);
    }
  return out;
}

export const STEEP = [60, 0.4];

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function blur(src, w, h, r, rows) {
  let a = src.slice();
  if (r < 1) return a;
  const b = new Float32Array(w * h),
    k = 1 / (2 * r + 1),
    col = new Float32Array(w);
  const j0 = rows ? rows[0] : 0,
    j1 = rows ? rows[1] : h - 1;
  for (let it = 0; it < 2; it++) {
    for (let j = j0; j <= j1; j++) {
      const o = j * w;
      let s = 0;
      for (let i = 0; i <= r && i < w; i++) s += a[o + i];
      for (let i = 0; i < w; i++) {
        b[o + i] = s * k;
        if (i + r + 1 < w) s += a[o + i + r + 1];
        if (i >= r) s -= a[o + i - r];
      }
    }
    col.fill(0);
    for (let j = j0; j <= Math.min(j1, j0 + r); j++) for (let i = 0, o = j * w; i < w; i++) col[i] += b[o + i];
    for (let j = j0; j <= j1; j++) {
      const o = j * w,
        p = (j + r + 1) * w,
        m = (j - r) * w,
        add = j + r + 1 <= j1,
        sub = j - r >= j0;
      for (let i = 0; i < w; i++) {
        a[o + i] = col[i] * k;
        if (add) col[i] += b[p + i];
        if (sub) col[i] -= b[m + i];
      }
    }
  }
  return a;
}

function noiseTable(seed) {
  const N = 128,
    o = new Float32Array(N * N);
  let s = seed;
  const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 8) / 16777216;
  for (const [per, wt] of [
    [16, 0.5],
    [32, 0.32],
    [64, 0.18],
  ]) {
    const L = Float32Array.from({ length: per * per }, R);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const fx = (i / N) * per,
          fy = (j / N) * per,
          x = fx | 0,
          y = fy | 0;
        let u = fx - x,
          v = fy - y;
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const x1 = (x + 1) % per,
          y1 = (y + 1) % per,
          a = L[y * per + x],
          b = L[y * per + x1],
          c = L[y1 * per + x],
          d = L[y1 * per + x1];
        o[j * N + i] += wt * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
      }
  }
  return (x, z) => (o[(((z * 2) | 0) & 127) * N + (((x * 2) | 0) & 127)] - 0.5) * 2.6;
}

function hollows(G) {
  if (!G || !G.heightAt) return () => 0;
  const C = 1.5,
    N = 1024,
    O = 512,
    H = new Float32Array(N * N).fill(NaN),
    Q = new Float32Array(N * N).fill(NaN);
  const h = (i, j) => {
    const k = j * N + i;
    let v = H[k];
    if (v !== v) v = H[k] = Math.max(G.heightAt((i - O) * C, (j - O) * C), -0.5);
    return v;
  };
  const at = (i, j) => {
    const k = j * N + i;
    let v = Q[k];
    if (v !== v)
      v = Q[k] =
        (h(i + 2, j) +
          h(i - 2, j) +
          h(i, j + 2) +
          h(i, j - 2) +
          h(i + 1, j + 1) +
          h(i - 1, j + 1) +
          h(i + 1, j - 1) +
          h(i - 1, j - 1)) /
          8 -
        h(i, j);
    return v;
  };
  return (x, z) => {
    const fx = Math.min(N - 4.001, Math.max(3, x / C + O)),
      fz = Math.min(N - 4.001, Math.max(3, z / C + O));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

export function planMap(plan, clear, G) {
  const gs = plan.grids.slice(0, 2);
  let W = 0,
    H = 0;
  const at = gs.map((g) => {
    const o = W;
    W += g.w;
    H = Math.max(H, g.h);
    return o;
  });
  const D = new Uint8Array(W * H * 4),
    hollow = hollows(G),
    n1 = noiseTable(7),
    n2 = noiseTable(91);
  const core = gs[0];
  gs.forEach((g, gi) => {
    const A = g.data,
      w = g.w,
      h = g.h,
      n = w * h,
      ox = at[gi];
    const c0 = new Float32Array(n),
      wt = new Float32Array(n),
      dr = new Float32Array(n),
      ht = new Float32Array(n),
      cap = new Float32Array(n).fill(9);
    let j0 = h,
      j1 = -1;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          o = k * 4;
        if (A[o] === 0 && A[o + 1] === 0) continue;
        const x = g.x0 + (i + 0.5) * g.cell,
          z = g.z0 + (j + 0.5) * g.cell,
          hb = A[o + 1] / 255;
        const res = clear(x, z, false),
          c = Math.min(1, Math.max(A[o] / 255, hb * 0.8) * res[0]);
        cap[k] = res[1];
        if (c <= 0.01) continue;
        c0[k] = c;
        wt[k] = c + 0.05;
        dr[k] = wt[k] * (A[o + 2] / 255) * (1 - 0.5 * hb);
        ht[k] = wt[k] * Math.max(A[o + 3] / 200, hb * 0.25) * (1 - 0.6 * hb);
        if (j < j0) j0 = j;
        j1 = j;
      }
    if (j1 < 0) return;
    const r1 = Math.max(1, Math.round(0.5 / g.cell)),
      r2 = Math.max(1, Math.round(1.5 / g.cell));
    const rows = [Math.max(0, j0 - 2 * r2), Math.min(h - 1, j1 + 2 * r2)];
    const soft = g.cell < 1 ? blur(c0, w, h, r1, rows) : c0,
      wide = blur(c0, w, h, r2, rows);
    const bw = blur(wt, w, h, r2, rows),
      bd = blur(dr, w, h, r2, rows),
      bh = blur(ht, w, h, r2, rows);
    for (let j = rows[0]; j <= rows[1]; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (bw[k] < 2e-3) continue;
        const q = (j * W + ox + i) * 4,
          x = g.x0 + (i + 0.5) * g.cell,
          z = g.z0 + (j + 0.5) * g.cell;
        let c = g.cell < 1 ? soft[k] * 0.75 + c0[k] * 0.3 + Math.max(0, c0[k] - soft[k]) * 0.3 : c0[k];
        if (c0[k] === 0 && c <= 0.02) c = 0;
        else if (c0[k] === 0) {
          if (gi > 0 && x > core.x0 && x < core.x1 && z > core.z0 && z < core.z1) c = 0;
          else {
            const res = clear(x, z, true);
            c *= res[0];
            cap[k] = res[1];
          }
        }
        const dry = bd[k] / bw[k],
          hgt = bh[k] / bw[k];
        const hol = Math.max(-1, Math.min(1, hollow(x, z) / 0.25));
        const inner = ss(0.2, 0.9, wide[k]);
        const a = Math.max(-0.5, Math.min(0.5, n1(x + 1024, z + 1024))),
          b = Math.max(-0.5, Math.min(0.5, n2(x * 0.8 + 1024, z * 0.8 + 1024)));
        const body = sat(0.55 + 0.2 * hol + 0.6 * a + 0.35 * (inner - 0.7) - 0.2 * (dry - 0.6));
        const tone = sat(0.47 + (dry - 0.6) * 0.5 - 0.22 * hol + 0.26 * (0.75 - inner) + 0.38 * b - 0.25 * a);
        const hh = Math.min(cap[k], (hgt * 0.9 + 0.06) * (0.6 + 0.9 * body));
        D[q] = Math.round(sat(c) * 255);
        D[q + 1] = Math.round(tone * 255);
        D[q + 2] = Math.min(255, Math.round(hh * 255));
        D[q + 3] = Math.round(body * 255);
      }
  });
  return { W, H, D, at, gs };
}

export function coverTiles(map, G, sizes) {
  const out = [];
  map.gs.forEach((g, gi) => {
    const S = sizes[gi] || 8,
      per = Math.round(S / g.cell),
      ox = map.at[gi];
    for (let tj = 0; tj * per < g.h; tj++)
      for (let ti = 0; ti * per < g.w; ti++) {
        let sum = 0;
        for (let j = Math.max(0, tj * per - 1); j < Math.min(g.h, (tj + 1) * per + 1); j++)
          for (let i = Math.max(0, ti * per - 1); i < Math.min(g.w, (ti + 1) * per + 1); i++)
            sum += map.D[(j * map.W + ox + i) * 4];
        if (sum < 255 * 0.5) continue;
        const x = g.x0 + ti * S,
          z = g.z0 + tj * S;
        const h = [
          G.heightAt(x, z),
          G.heightAt(x + S, z),
          G.heightAt(x, z + S),
          G.heightAt(x + S, z + S),
          G.heightAt(x + S / 2, z + S / 2),
        ];
        const sx = (h[1] + h[3] - h[0] - h[2]) / (2 * S),
          sz = (h[2] + h[3] - h[0] - h[1]) / (2 * S);
        out.push({
          x,
          z,
          S,
          gi,
          lo: Math.min(...h),
          hi: Math.max(...h),
          y: h[4],
          sx,
          sz,
          fill: sum / 255 / (per * per),
        });
      }
  });
  return out;
}

export const coverWGSL = (map) => {
  const g0 = map.gs[0],
    g1 = map.gs[1] || g0,
    f = (v) => (+v).toFixed(4);
  return /*wgsl*/ `
@group(1) @binding(7) var cvP: texture_2d<f32>;
@group(1) @binding(8) var<storage, read> cvV: array<u32>;
@group(1) @binding(9) var cvC: texture_2d_array<f32>;
@group(1) @binding(10) var cvD: texture_2d_array<f32>;
@group(1) @binding(11) var cvR: sampler;

const CV_MAP = vec2f(${f(map.W)}, ${f(map.H)});
fn cvPlanUV(xz: vec2f, gi: f32) -> vec2f {
  var o = vec4f(${f(g0.x0)}, ${f(g0.z0)}, ${f(g0.cell)}, ${f(map.at[0])}); var sz = vec2f(${f(g0.w)}, ${f(g0.h)});
  if (gi > 0.5) { o = vec4f(${f(g1.x0)}, ${f(g1.z0)}, ${f(g1.cell)}, ${f(map.at[1] || 0)}); sz = vec2f(${f(g1.w)}, ${f(g1.h)}); }
  let c = clamp((xz - o.xy) / o.z, vec2f(0.5), sz - 0.5);
  return (c + vec2f(o.w, 0.0)) / CV_MAP;
}
fn cvPlan(xz: vec2f, gi: f32) -> vec4f { return textureSampleLevel(cvP, scS, cvPlanUV(xz, gi), 0.0); }
const CV_MACRO = ${f(1 / 17)};
const CV_REL = ${f(1 / 11.3)};
const CV_FINE = ${f(1 / 1.5)};
fn cvRot(v: vec2f) -> vec2f { return vec2f(v.x * 0.8 - v.y * 0.6, v.x * 0.6 + v.y * 0.8); }

fn cvMask(P: vec4f, M: vec4f, clump: f32) -> f32 {
  let seam = smoothstep(0.8, 0.98, M.y);
  let n = 0.52 + (M.x - 0.5) * 0.55 + (0.5 - clump) * 0.8 + (M.w - 0.5) * 0.25 - seam * 0.35;
  let c = P.x * 1.15 - 0.03 - (1.0 - smoothstep(0.1, 0.45, P.w)) * 0.35 * P.x;
  return c - n;
}

fn cvCol(t: f32) -> vec3f {
  let c0 = vec3f(0.044, 0.066, 0.014); let c1 = vec3f(0.070, 0.088, 0.018); let c2 = vec3f(0.106, 0.104, 0.024);
  let c3 = vec3f(0.132, 0.110, 0.036); let c4 = vec3f(0.146, 0.112, 0.052);
  let x = clamp(t, 0.0, 1.0) * 4.0;
  var c = mix(c0, c1, clamp(x, 0.0, 1.0));
  c = mix(c, c2, clamp(x - 1.0, 0.0, 1.0));
  c = mix(c, c3, clamp(x - 2.0, 0.0, 1.0));
  return mix(c, c4, clamp(x - 3.0, 0.0, 1.0));
}
fn cvTone(P: vec4f, M: vec4f) -> f32 { return P.y + (M.z - 0.5) * 0.36; }
fn cvH(x: u32) -> f32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h;
  return f32(h & 0xffffffu) / 16777216.0;
}

fn cvVert(vi: u32, e: u32) -> ScV {
  var o: ScV;
  let id = (e & 0xffffffu) * 4u; let lod = (e >> 24u) & 63u;
  let A = scI[id]; let B = scI[id + 1u];
  var seg = array<u32, ${LODS.length}>(${LODS.map((l) => l[1] + 'u').join(',')});
  let ns = seg[lod]; let nmat = ns * ns * 6u;
  let cn = scCorner(vi % 6u) * 0.5 + 0.5;
  let S = A.w; let gi = B.z;
  var at = A.xz + (vec2f(f32((vi / 6u) % ns), f32((vi / 6u) / ns)) + cn) / f32(ns) * S;
  let ci = (max(vi, nmat) - nmat) / 6u; let fi = f32(ci);
  let sd = u32(B.w) * 1024u + ci * 4u;
  let r1 = cvH(sd); let r2 = cvH(sd + 1u);
  if (vi >= nmat) {
    at = A.xz + fract(vec2f(0.7548777, 0.5698403) * fi + vec2f(cvH(u32(B.w)), cvH(u32(B.w) + 7u)) + (vec2f(r1, r2) - 0.5) * 0.12) * S;
  }
  let ctr = A.xz + S * 0.5;
  let toE = scU.eye.xyz - vec3f(at.x, A.y + dot(B.xy, at - ctr), at.y); let dl = max(length(toE), 0.5);
  let de = dl * scU.eye.w * 1000.0 / scU.d.y;
  let want = max(${NC}.0 * pow(${D0}.0 / de, ${PW}), ${KMIN}.0); let keep = min(want, ${NC}.0);
  let lodf = clamp(log2(${NC}.0 / keep) / 5.0, 0.0, 1.0);
  let stand = (1.0 - smoothstep(${f(FAR * 0.75)}, ${f(FAR)}, de)) * (1.0 - smoothstep(${f(STEEP[0] * 0.7)}, ${f(STEEP[0])}, de) * smoothstep(${f(STEEP[1] * 0.5)}, ${f(STEEP[1])}, toE.y / dl));
  let cam = gCam(); let L = gSunDir();
  let gn = normalize(vec3f(-B.x, 1.0, -B.y));
  let hk = scU.d.z;
  var w: vec3f; var n = gn; var dif = 1.0; var thru = 0.0;
  if (vi < nmat) {
    let xz = at;
    let P = cvPlan(xz, gi);
    let gy = gHeight(xz);
    let dist = distance(cam, vec3f(xz.x, gy, xz.y));
    let body = smoothstep(0.2, 0.9, P.x) * P.z * hk;
    let lift = min(body * mix(0.1, 0.25, lodf) * (0.5 + P.w) + min(0.015 + dist * 0.001, 0.2), 0.45) - (1.0 - smoothstep(0.0, 0.1, P.x)) * 0.05;
    w = vec3f(xz.x, gy + lift, xz.y);
    if (lod < 5u) {
      let e2 = 0.6; n = normalize(vec3f(gy - gHeight(xz + vec2f(e2, 0.0)), e2, gy - gHeight(xz + vec2f(0.0, e2))));
      n = normalize(mix(n, vec3f(0.0, 1.0, 0.0), 0.3));
    }
    dif = 0.3 + 0.8 * max(dot(n, L), 0.0);
    thru = 0.08 * scU.a.y;
    o.o.uv = vec4f(xz, dif, thru);
    o.o.cell = vec4f(0.0, 1.0, 0.0, gi);
    o.o.lit = vec3f(stand, lodf, 0.0);
    o.sp = w + vec3f(0.0, 0.4, 0.0);
    o.ap = w + vec3f(0.0, 0.5, 0.0);
  } else {
    let r3 = cvH(sd + 2u); let r4 = cvH(sd + 3u);
    let life = clamp((want - fi) / max(1.0, keep * 0.25), 0.0, 1.0) * clamp(stand * 2.0 - fract(r3 * 5.7), 0.0, 1.0);
    if (life <= 0.01) { o.dead = true; return o; }
    let xz = at;
    let P = cvPlan(xz, gi);
    if (P.x < 0.05) { o.dead = true; return o; }
    let M = textureSampleLevel(cvD, cvR, cvRot(xz) * CV_MACRO, 2, 2.0);
    let Rl = textureSampleLevel(cvD, cvR, xz * CV_REL, 1, 2.5);
    let m = cvMask(P, M, Rl.x);
    let air = smoothstep(0.08, 0.2, toE.y / dl) * smoothstep(30.0, 50.0, de);
    let grow = life * smoothstep(-0.2, 0.05, m) * mix(1.0, smoothstep(0.45, 0.7, P.w * 0.6 + Rl.x * 0.4 + (r4 - 0.5) * 0.2), air);
    if (grow <= 0.01) { o.dead = true; return o; }
    let gy = gHeight(xz);
    let base = vec3f(xz.x, gy, xz.y);
    let toC = cam - base; let dist = length(toC); let V = toC / dist;
    let loose = r4 > smoothstep(14.0, 26.0, de) * 0.75 - 0.2 * smoothstep(0.35, 0.5, P.z) * smoothstep(8.0, 16.0, de);
    let sc = sqrt(${NC}.0 / keep) * S / 4.0;
    var ch: f32; var cw: f32; var layer: f32;
    if (loose) {
      ch = (P.z * 0.7 + 0.12) * hk * (0.65 + 0.7 * r1);
      cw = clamp(0.3 * pow(sc, 0.8), 0.3, 0.8) * (0.8 + 0.4 * r2);
      ch = max(ch, cw * 0.6);
      layer = select(0.0, 1.0, r2 < 0.3);
    } else {
      let crest = 0.65 + 0.7 * Rl.x;
      ch = (P.z * 1.0 + 0.08) * hk * (0.7 + 0.6 * r1) * (0.7 + 0.6 * M.w) * crest * (1.0 + 0.1 * lodf);
      ch = max(ch, 0.16);
      cw = clamp(max(0.24 * pow(sc, 0.85), ch * 0.9), 0.26, 1.3) * (0.8 + 0.4 * r2);
      ch = max(ch, min(cw * 0.8, 0.58));
      let leafy = P.w + (r2 - 0.5) * 0.5;
      let pick = floor(min(r3, 0.999) * 3.0);
      layer = select(select(select(2.0, 4.0, pick > 0.5), 7.0, pick > 1.5), select(select(3.0, 5.0, pick > 0.5), 6.0, pick > 1.5), leafy > 0.7);
    }
    ch *= mix(0.35, 1.0, grow) * mix(0.75, 1.0, smoothstep(0.0, 0.4, m)); cw *= mix(0.5, 1.0, grow);
    let vh = normalize(V.xz + vec2f(1e-4, 0.0));
    let tw = (r3 - 0.5) * select(0.5, 1.2, loose);
    let f2 = scToW(vh, vec2f(cos(tw), sin(tw)));
    let side = vec3f(-f2.y, 0.0, f2.x);
    let back = vec3f(-vh.x, 0.0, -vh.y) * (clamp(V.y, 0.0, 1.0) * 0.7);
    let up = normalize(vec3f(0.0, 1.0, 0.0) + back + vec3f(r1 - 0.5, 0.0, r2 - 0.5) * select(0.15, 0.35, loose));
    let sx = (cn.x * 2.0 - 1.0) * cw;
    w = base + side * sx + vec3f(0.0, dot(B.xy, side.xz * sx) * 0.8 - 0.02 - ch * select(0.08, 0.03, loose), 0.0) + up * (cn.y * ch);
    o.wk = select(0.08, 0.25, loose) * cn.y * ch * (1.0 - smoothstep(30.0, 60.0, dist)); o.wph = fract(r1 + M.z);
    o.root = base;
    let sl = (Rl.yz - 0.5) * 2.0;
    n = normalize(gn + side * (cn.x - 0.5) * 1.1 + vec3f(r1 - 0.5, 0.0, r2 - 0.5) * 0.3 + vec3f(sl.x, 0.0, sl.y) * 0.8);
    dif = (0.35 + 0.85 * max(dot(n, L), 0.0)) * mix(select(0.7, 0.78, loose), 1.06, cn.y) * (0.84 + 0.32 * fract(r4 * 7.3)) * (0.85 + 0.3 * Rl.x);
    thru = (0.15 + 0.8 * pow(max(-dot(V, L), 0.0), 3.0)) * scU.a.y * select(0.6, 1.0, loose) * (0.4 + 0.6 * cn.y);
    let tone = 0.47 + (cvTone(P, M) - 0.5) * 0.85 + (r2 - 0.5) * 0.2 + (Rl.w - 0.5) * 0.16;
    o.o.lit = cvCol(tone) * scU.c.x * 0.9;
    o.o.lit2 = vec4f(cvCol(max(tone, 0.7) + 0.15) * scU.c.x * 0.9, 1.0);
    o.o.uv = vec4f(select(cn.x, 1.0 - cn.x, r1 > 0.5), 1.0 - cn.y, dif, thru);
    o.o.cell = vec4f(layer, 0.0, lodf, gi);
    o.sp = base + vec3f(0.0, 0.3 + ch * 0.6, 0.0);
    o.ap = base + vec3f(0.0, 0.5, 0.0);
  }
  o.o.p = w; o.o.q = w;
  o.pull = min(0.02 + distance(cam, w) * 0.003, 0.5);
  o.o.k = vec4f(0.0, -1.0, 0.0, 1.0);
  o.an = gn;
  return o;
}

struct CvF { alb: vec3f, sh: f32, cov: f32, dif: f32 };
fn cvFrag(i: ScVO, gx: vec2f, gy: vec2f) -> CvF {
  var f: CvF; f.dif = i.uv.z;
  let ss_ = min(scU.a.z, 1.0);
  if (i.cell.y < 0.5) {
    let fp = sqrt(length(gx) * length(gy)) * 256.0;
    let lim = min(1.0, 32.0 / max(fp, 1e-4)) * 0.8;
    let t = textureSampleGrad(cvC, scS, i.uv.xy, i32(i.cell.x), gx * lim, gy * lim);
    let far = smoothstep(3.0, 24.0, fp);
    f.cov = clamp((t.a - 0.4) * mix(2.4, 3.0, far) + 0.5, 0.0, 1.0);
    f.alb = mix(i.lit, i.lit2.rgb, t.b * 0.7) * (1.0 + (t.g - 0.5) * (0.6 + 0.8 * far)) * 0.95;
    f.sh = mix(0.72, max(0.72 + (t.r * 1.15 - 0.72) * (1.0 + 0.8 * far), 0.2), ss_);
    return f;
  }
  let xz = i.uv.xy;
  let P = cvPlan(xz, i.cell.w);
  if (P.x < 0.01) { f.cov = 0.0; return f; }
  let lx = length(gx); let ly = length(gy); let fp = sqrt(lx * ly);
  let far = smoothstep(0.01, 0.15, fp);
  let ax = gx * min(1.0, 3.0 * fp / max(lx, 1e-5)); let ay = gy * min(1.0, 3.0 * fp / max(ly, 1e-5));
  let M = textureSampleGrad(cvD, cvR, cvRot(xz) * CV_MACRO, 2, cvRot(ax) * CV_MACRO, cvRot(ay) * CV_MACRO);
  let R = textureSampleGrad(cvD, cvR, xz * CV_REL, 1, ax * CV_REL, ay * CV_REL);
  var D = vec4f(0.5, 0.61, 0.5, 0.26);
  let near = 1.0 - smoothstep(0.02, 0.05, fp);
  if (near > 0.0) { D = mix(D, textureSampleGrad(cvD, cvR, xz * CV_FINE, 0, ax * CV_FINE, ay * CV_FINE), near); }
  let m = cvMask(P, M, R.x) + (D.r - 0.5) * 0.3;
  let thin = mix(0.6, 1.0, smoothstep(0.0, 0.3, m + (D.r - 0.5) * 0.4) * 0.7 + 0.3 * smoothstep(0.1, 0.6, P.w));
  f.cov = clamp(m * mix(8.0, 3.5, far) + 0.5, 0.0, 1.0) * thin * smoothstep(0.0, 0.08, P.x);
  let tone = 0.5 + (cvTone(P, M) - 0.5) * 1.25 + (R.w - 0.5) * 0.2 + (1.0 - smoothstep(0.0, 0.35, m)) * 0.15 - (R.x - 0.5) * 0.12;
  let base = cvCol(tone) * scU.c.x;
  let dryc = cvCol(max(tone, 0.7) + 0.15) * scU.c.x;
  f.alb = mix(base, dryc, D.a * 0.6) * (0.75 + 0.5 * D.b) * (0.85 + 0.3 * M.w);
  let lum = dot(f.alb, vec3f(0.3, 0.6, 0.1)); f.alb = mix(f.alb, vec3f(lum), 0.22 * far) * (1.0 - 0.1 * far);
  let L = gSunDir();
  let sl = (R.yz - 0.5) * 2.0;
  let relief = (0.6 + 0.6 * P.w) * ss_;
  f.dif = max(i.uv.z + dot(sl, L.xz) * 1.3 * relief, 0.15);
  let ao = mix(0.64, 1.2, R.x);
  let sh = D.g * 1.3 * mix(1.0, ao, min(relief, 1.0));
  let under = mix(1.05, mix(0.75, 0.8, i.lit.y), i.lit.x);
  f.sh = mix(0.8, sh, ss_) * under;
  return f;
}
`;
};
