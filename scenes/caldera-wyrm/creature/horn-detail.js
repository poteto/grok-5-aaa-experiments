import { hornTex } from './horn-bake.js';

export const HORN_DETAIL = { on: true, quality: 'rich' };

let layer0 = 3,
  ready = false;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm = (a, f = [0, 1, 0]) => {
    const l = len(a);
    return l > 1e-9 ? mul(a, 1 / l) : f;
  };
const rej = (a, n) => sub(a, mul(n, dot(a, n)));
const hash = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function measure(M) {
  const I = M.index,
    par = new Int32Array(M.count).map((_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  const mine = (i) => {
    const k = M.attr0[i * 4 + 3];
    return (k === 10 && M.attr2[i * 4 + 3] > 0.5) || k === 11 || k === 12 || k === 15 || k === 17 || k === 18;
  };
  for (let t = 0; t < I.length; t += 3)
    if (mine(I[t])) {
      const a = find(I[t]);
      par[find(I[t + 1])] = a;
      par[find(I[t + 2])] = a;
    }
  const seen = new Uint8Array(M.count),
    comps = new Map();
  for (let t = 0; t < I.length; t++) {
    const i = I[t];
    if (seen[i] || !mine(i)) continue;
    seen[i] = 1;
    const r = find(i);
    let c = comps.get(r);
    if (!c) comps.set(r, (c = []));
    c.push(i);
  }
  M.ext = M.ext || new Float32Array(M.count * 2);
  const P = (i) => [M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]],
    D = (i) => [M.attr2[i * 4], M.attr2[i * 4 + 1], M.attr2[i * 4 + 2]];
  const mark = (i) => {
    M.attr0[i * 4 + 2] += 4;
  };
  let id = 0;
  for (const V of comps.values()) {
    id++;
    const i0 = V[0],
      kind = M.attr0[i0 * 4 + 3],
      p0 = P(i0),
      side = p0[0] < 0 ? -1 : 1;
    const seed0 = M.attr1[i0 * 4 + 2],
      seed = kind === 10 ? seed0 : hash(id * 1.37 + seed0 * 91);
    let wear = 0;
    for (const i of V) wear = Math.max(wear, M.attr1[i * 4 + 1]);
    let C = [0, 0, 0];
    for (const i of V) C = add(C, P(i));
    C = mul(C, 1 / V.length);
    if (kind === 18) {
      let N = [0, 0, 0];
      for (const i of V) if (M.attr1[i * 4] > 0.3) N = add(N, [M.nrm[i * 3], M.nrm[i * 3 + 1], M.nrm[i * 3 + 2]]);
      const f = nrm(D(i0), [0, 0, 1]);
      N = nrm(rej(N, f));
      if (N[1] < 0) N = mul(N, -1);
      const s = cross(f, N);
      let A = [0, 0, 0],
        na = 0,
        L = 0.01,
        W = 0.01;
      for (const i of V)
        if (M.attr1[i * 4] > 0.95) {
          A = add(A, P(i));
          na++;
        }
      A = na ? mul(A, 1 / na) : C;
      for (const i of V) {
        const d = sub(P(i), C);
        L = Math.max(L, Math.abs(dot(d, f)));
        W = Math.max(W, Math.abs(dot(d, s)));
      }
      for (const i of V) {
        const d = sub(P(i), C),
          e = sub(P(i), A),
          u = dot(d, f),
          v = dot(d, s);
        M.attr0[i * 4] = u;
        M.attr0[i * 4 + 1] = v;
        mark(i);
        M.attr1.set([M.attr1[i * 4], dot(e, f) / L, seed, dot(e, s) / W], i * 4);
        M.attr2.set([f[0], f[1], f[2], W], i * 4);
        M.ext[i * 2] = wear;
        M.ext[i * 2 + 1] = L;
      }
      continue;
    }
    const key = (i) => (kind === 10 || kind === 17 ? M.attr0[i * 4] : Math.round(M.attr1[i * 4] * 1000));
    const G = new Map();
    for (const i of V) {
      const k = key(i);
      let g = G.get(k);
      if (!g) G.set(k, (g = []));
      g.push(i);
    }
    const rings = [...G.keys()]
      .sort((a, b) => a - b)
      .map((k) => {
        const g = G.get(k);
        let c = [0, 0, 0],
          d = [0, 0, 0];
        for (const i of g) {
          c = add(c, P(i));
          d = add(d, D(i));
        }
        return { g, c: mul(c, 1 / g.length), d: nrm(d), t: M.attr1[g[0] * 4] };
      });
    if (rings.length < 3) continue;
    const nr = rings.length;
    for (let r = 0; r < nr; r++) {
      const d = sub(rings[Math.min(nr - 1, r + 1)].c, rings[Math.max(0, r - 1)].c);
      if (len(d) > 1e-4 && kind !== 10 && kind !== 17) rings[r].d = nrm(add(nrm(d), rings[r].d));
    }
    let u = 0;
    rings.forEach((r, j) => {
      if (j) u += len(sub(r.c, rings[j - 1].c));
      r.u = u;
    });
    const z = rings.find((r) => r.t > 0) || rings[0],
      zi = Math.max(0, rings.indexOf(z) - 1),
      u0 = rings[zi].u,
      L = Math.max(0.02, u - u0);
    const mid = rings[Math.floor(nr * 0.55)],
      bend = sub(rings[nr - 1].d, rings[Math.floor(nr * 0.2)].d);
    let E;
    if (kind === 10) E = M.attr2[i0 * 4 + 3] < 1.5 ? [side, 0.45, 0] : [side, 0.3, 0];
    else if (kind === 17) {
      let best = mid.g[0];
      for (const i of mid.g) if (M.attr1[i * 4 + 3] > M.attr1[best * 4 + 3]) best = i;
      E = sub(P(best), mid.c);
    } else if (kind === 12) E = [side, 0, -0.3];
    else E = len(bend) > 0.2 ? mul(bend, -1) : [0, 1, 0];
    const mi = rings.indexOf(mid);
    mid.e = nrm(rej(E, mid.d), nrm(rej([0, 0, 1], mid.d), [1, 0, 0]));
    for (let r = mi + 1; r < nr; r++) rings[r].e = nrm(rej(rings[r - 1].e, rings[r].d), rings[r - 1].e);
    for (let r = mi - 1; r >= 0; r--) rings[r].e = nrm(rej(rings[r + 1].e, rings[r].d), rings[r + 1].e);
    for (const r of rings) {
      const b = cross(r.d, r.e);
      const q = r.g
        .map((i) => {
          const d = sub(P(i), r.c);
          return { i, a: Math.atan2(dot(d, b), dot(d, r.e)), p: P(i) };
        })
        .sort((x, y) => x.a - y.a);
      let acc = 0;
      q.forEach((o, j) => {
        if (j) acc += len(sub(o.p, q[j - 1].p));
        o.s = acc;
      });
      r.girth = acc + len(sub(q[0].p, q[q.length - 1].p));
      r.q = q;
      let j = q.findIndex((o) => o.a >= 0);
      if (j < 0) j = 0;
      const A = q[(j + q.length - 1) % q.length],
        B = q[j],
        sa = j === 0 ? A.s - r.girth : A.s,
        aa = j === 0 ? A.a - 2 * Math.PI : A.a;
      r.s0 = sa + (B.s - sa) * Math.min(1, Math.max(0, -aa / Math.max(1e-6, B.a - aa)));
    }
    const gm = mid.girth,
      tipR = rings[nr - 2],
      broken = kind === 17 && tipR.girth > gm * Math.max(0.45, (2.2 * (1 - tipR.t)) / (1 - mid.t));
    for (const r of rings)
      for (const o of r.q) {
        const i = o.i,
          a = r.girth > 1e-5 ? ((o.s - r.s0) / r.girth) * 2 * Math.PI : o.a;
        M.attr0[i * 4] = r.u - u0;
        M.attr0[i * 4 + 1] = 0;
        mark(i);
        M.attr1.set([r.t, Math.cos(a), seed, Math.sin(a)], i * 4);
        M.attr2.set([r.d[0], r.d[1], r.d[2], Math.max(r.girth, 0.01)], i * 4);
        M.ext[i * 2] = kind === 10 ? gm : kind === 17 ? wear : gm;
        M.ext[i * 2 + 1] = L + (broken ? 10 : 0);
      }
  }
}

export function setHornState(l0, r) {
  layer0 = l0;
  ready = r;
}

export function hornPrep(K, opts) {
  ready = false;
  if (!HORN_DETAIL.on) return K;
  if (!K || !K.meshes || !K.meshes[1] || !K.tex || !K.meshes[1].attr2)
    throw new Error('horn-detail: unexpected skin layout');
  measure(K.meshes[1]);
  layer0 = opts?.skipTex ? 3 : Math.min(3, K.tex.length);
  if (!opts?.skipTex) K.tex = [...K.tex.slice(0, layer0), ...hornTex(), ...K.tex.slice(layer0)];
  ready = true;
  return K;
}

export function hornWgsl(src) {
  const sig = /fn hideMat\(([^)]*)\)\s*->\s*HideM\s*\{/;
  if (!HORN_DETAIL.on) return src;
  const m = ready && src.match(sig);
  if (!m) throw new Error('horn-detail: hideMat not found');
  const names = m[1].split(',').map((s) => s.split(':')[0].trim());
  if (names.length !== 11) throw new Error('horn-detail: hideMat signature changed');
  return (
    src.replace('fn hideMat(', 'fn hd_base(') +
    code() +
    `
fn hideMat(${m[1]}) -> HideM {
  let k = ${names[5]};
  if (k > 9.5 && k < 18.5) {
    if (${names[2]}.z > 3.5) { return hd_shaft(${names[0]}, ${names[1]}, vec4f(${names[2]}.xy, ${names[2]}.z - 4.0, k), ${names[3]}, ${names[4]}, k, ${names[6]}, ${names[9]}); }
    if (k > 12.5 && k < 13.5) { return hd_eye(${names[0]}, ${names[3]}, ${names[6]}, ${names[9]}); }
  }
  return hd_base(${names.join(', ')});
}
`
  );
}

const code = () => {
  const hi = HORN_DETAIL.quality !== 'cheap';
  return /* wgsl */ `
const hd_L0 = ${layer0}; const hd_L1 = ${layer0 + 1}; const hd_L2 = ${layer0 + 2};
fn hd_s(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn hd_h(i: f32, s: f32) -> f32 { return h21(vec2i(i32(floor(i)) + 4096, i32(s * 9973.0))); }
fn hd_n(x: f32, s: f32) -> f32 {
  let i = floor(x); let f = x - i; return mix(hd_h(i, s), hd_h(i + 1.0, s), f * f * (3.0 - 2.0 * f));
}
fn hd_vis(size: f32, fp: f32) -> f32 { return 1.0 - smoothstep(0.25, 0.7, fp / size); }
fn hd_g(x: f32) -> f32 { return exp(-x * x); }
fn hd_wrap(a: f32) -> f32 { return a - TAU * floor(a / TAU + 0.5); }
fn hd_tex(uv: vec2f, L: i32, g: f32) -> vec4f {
  return textureSampleGrad(c_det, skinSamp, uv, L, vec2f(g, 0.0), vec2f(0.0, g));
}

fn hd_line(d: f32, w: f32, fp: f32) -> f32 {
  let e = max(w, fp * 0.75);
  return (1.0 - smoothstep(e * 0.35, e * 1.25, abs(d))) * mix(sat(w / e), 1.0, 0.55) * sat(w / (0.15 * e + 1e-5));
}

fn hd_split(u: f32, a: f32, rad: f32, a0: f32, u0: f32, u1: f32, w: f32, s: f32, fp: f32, open_: f32) -> vec3f {
  let q = (u - u0) / (u1 - u0); if (q < 0.0 || q > 1.0) { return vec3f(0); }
  let prof = mix(sin(3.14159 * q), q * q * (1.0 - 0.6 * hd_s(0.85, 1.0, q)) * 1.3, open_);
  let off = (hd_n(u * 5.0 + s * 50.0, s) - 0.5) * 0.09 + (hd_n(u * 17.0, s + 0.3) - 0.5) * 0.03 * hd_vis(0.05, fp) + (hd_n(u * 47.0, s + 0.5) - 0.5) * 0.01 * hd_vis(0.02, fp);
  let d = hd_wrap(a - a0) * rad + off * clamp(rad * 8.0, 0.4, 1.0);
  let ww = w * prof * (0.4 + 1.1 * hd_n(u * 11.0, s + 0.6));
  let core = hd_line(d, ww, fp);
  let lip = hd_line(d, ww * 3.0 + 0.004, fp) * (1.0 - core);
  return vec3f(core, lip, clamp(d / max(ww * 1.5, fp), -1.0, 1.0));
}

fn hd_rings(u: f32, a: f32, pitch: f32, s: f32, fp: f32, expo: f32) -> vec4f {
  let wob = 0.35 * sin(a + s * 20.0) + 0.2 * sin(2.0 * a + u * 4.0 + s * 7.0) + 0.1 * sin(3.0 * a - u * 7.0);
  let x = u / pitch; let ph = x + 2.4 * hd_n(x * 0.2, s) + 0.9 * hd_n(x * 0.55, s + 0.11) + wob;
  let id = floor(ph); let f = ph - id; let h1 = hd_h(id, s + 0.2); let h2 = hd_h(id, s + 0.4);
  let h3 = hd_h(id, s + 0.7);

  let arc = 0.05 + 0.95 * hd_s(0.0, 0.95, cos(a - (h3 - 0.5) * 3.6));
  let amp = (0.1 + 1.4 * h1 * h1) * mix(arc, 0.25 + 0.75 * arc, expo);
  let vis = hd_vis(pitch * 0.8, fp);
  let ridge = hd_s(0.0, 0.75, f) * (1.0 - hd_s(0.78, 1.0, f));
  let dg = (select(f, f - 1.0, f > 0.5)) * pitch;
  let gid = select(id, id + 1.0, f > 0.5); let gh = hd_h(gid, s + 0.9);
  let groove = hd_line(dg, pitch * (0.04 + 0.1 * gh * gh), fp) * (0.12 + 0.88 * gh * gh * gh * 1.3) * hd_s(-0.7, 0.5, cos(a - gh * 9.0));
  let slope = -0.5 * sin(3.14159 * sat(f / 0.7)) * step(f, 0.7) + 1.0 * sin(3.14159 * sat((f - 0.7) / 0.3));
  let tone = mix(h2, hd_h(id + 1.0, s + 0.4), hd_s(0.3, 1.0, f));
  return vec4f(mix(0.45, ridge * amp, vis), groove * mix(0.4, 1.0, vis), mix(0.5, tone, 0.35 + 0.65 * vis), slope * amp * vis);
}

fn hd_shaft(r: vec3f, n: vec3f, a0: vec4f, a1: vec4f, a2: vec4f, kind: f32, fp: f32, Lr: vec3f) -> HideM {
  var m: HideM; m.occ = 1.0; m.macroOcc = a0.z; m.shadow = 1.0; m.fillK = 1.0; m.sunK = 1.0; m.spec = 0.5;
  m.rough = 0.6; m.crown = 0.3;
  let u = a0.x; let t = sat(a1.x); let s = a1.z;
  var T = a2.xyz - n * dot(a2.xyz, n); T = T / max(length(T), 0.2);
  let B = cross(T, n);
  let broken = step(9.0, g_x.y); let L = g_x.y - 10.0 * broken;
  let gain = 1.00; let rel = 1.00;
  let h1 = hd_h(1.0, s); let h2 = hd_h(2.0, s); let h3 = hd_h(3.0, s); let h4 = hd_h(4.0, s);
  let off = vec2f(h1 * 7.0, h2 * 5.0);
  let fpx = max(fp, 0.6 * max(length(g_dx), length(g_dy)));
  let bias = 0.75;

  if (kind > 17.5) {
    let sc = 1.6; let uv = a0.xy * sc + off; let g = fpx * sc * bias;
    let S = hd_tex(uv, hd_L0, g); let Dm = hd_tex(uv * 0.8 + 0.3, hd_L1, g * 0.8); let Cr = ${hi ? 'hd_tex(uv * 0.7, hd_L2, g * 0.7)' : 'vec4f(S.x, S.y, S.z, Dm.w)'};
    let e = a1.yw; let rr = length(e * vec2f(0.8, 1.0)); let an = atan2(e.y, e.x);
    let wear = g_x.x;
    let ph = rr * 4.5 + 0.8 * Dm.w + (S.w - 0.5) * 0.6; let f = fract(ph);
    let vis = hd_vis(L / 4.5, fp);
    let band = (hd_s(0.1, 0.8, f) - 0.5) * vis; let gr = hd_line((f - 0.5) * L / 4.5, 0.006, fp) * vis;
    let keel = hd_s(0.45, 0.0, abs(e.y) + (S.w - 0.5) * 0.4) * hd_s(0.2, 0.7, t);
    let ck = hd_split(rr * L, an, max(rr, 0.2) * L, (h1 - 0.5) * 6.0, 0.0, L * 0.9, 0.008, s, fp, 0.0).x * step(0.4, h3);
    let crownw = hd_s(0.15, 0.6, t + (Dm.w - 0.5) * 0.4);
    var c = mix(lk_keratin(), lk_dorsal(), 0.5) * (0.7 + 0.6 * h2) * (0.6 + 0.8 * S.w) * (1.0 + 0.5 * band);
    c = mix(c, lk_tip() * (0.6 + 0.3 * h4), sat(keel * (0.2 + 0.4 * wear) + Dm.z * 0.25 * crownw));
    c *= (1.0 - 0.5 * gr) * (1.0 - 0.7 * max(ck, Dm.x * 0.7));
    let grit = sat((1.0 - crownw) * 0.8 + gr * 0.5 - 0.3 + (Cr.z - 0.5) * 1.5) * hd_s(-0.2, 0.6, n.y);
    c = mix(lk_dorsal() * (0.7 + 0.6 * Cr.z), c, crownw);
    c = mix(c, vec3f(0.08, 0.072, 0.062), grit * 0.3);
    m.alb = max(c, vec3f(0.005)) * lk_kerK();
    let pol = keel * (1.0 - grit);
    m.rough = mix(0.75, 0.5, pol); m.spec = mix(0.12, 0.4, pol) * lk_kerGloss(); m.crown = 0.1 + 0.4 * pol;
    m.glint = 0.0;
    m.occ = 1.0 - 0.4 * max(gr, ck); m.macroOcc *= 0.85; m.dorsal = 1.0;
    m.sunK = mix(0.8, 0.55, crownw) * (1.0 + 0.3 * band);
    let Bs = cross(a2.xyz, n);
    m.dn = ((T * (S.x - 0.5) + Bs * (S.y - 0.5)) * 1.6 + (T * (Cr.x - 0.5) + Bs * (Cr.y - 0.5)) * 1.2) * rel;
    return m;
  }

  let a = atan2(a1.w, a1.y); let girth = a2.w; let rad = girth / TAU;
  let expo = cos(a);

  if (kind > 11.5 && kind < 12.5) {
    let age = sat(h1 * 1.2 - 0.15 + 0.2 * hd_s(-9.8, -8.8, r.z));
    let sc = 3.0; let uv = vec2f(u, a * 0.03) * sc + off; let g = fpx * sc * 0.6;
    let S = hd_tex(uv, hd_L0, g); let Dm = hd_tex(uv * 0.6 + 0.5, hd_L1, g * 0.6);
    let ivory = vec3f(0.6, 0.52, 0.38); let ochre = vec3f(0.45, 0.25, 0.07); let brown = vec3f(0.2, 0.1, 0.035);
    var c = mix(ivory, ochre, hd_s(0.35, 0.75, age)); c = mix(c, brown, hd_s(0.8, 1.0, age) * 0.8);

    let climb = 0.3 + 0.3 * age + (S.w - 0.5) * 0.5 + 0.05 * expo;
    let st = hd_s(climb + 0.15, climb - 0.15, t);
    c = mix(c, mix(vec3f(0.2, 0.12, 0.05), vec3f(0.1, 0.06, 0.03), age), st * 0.85);
    let spot = sat(Dm.z * 1.5 + Dm.x) * hd_s(0.3, 0.7, h3 + 0.3 * age);
    c = mix(c, vec3f(0.07, 0.045, 0.025), spot * 0.8);
    c *= 0.8 + 0.4 * S.w;

    let chipT = step(0.72, h4) * hd_s(0.8, 0.9, t + 0.12 * sin(a + h2 * 6.0));
    c = mix(c, vec3f(0.16, 0.11, 0.06), chipT * 0.8);

    m.alb = c;
    m.rough = mix(0.3, 0.55, max(st, age * 0.6)); m.spec = 1.1; m.crown = 0.8;
    m.glint = 0.5 * (1.0 - st) * (1.0 - age * 0.6);
    m.occ = 0.8 + 0.2 * t; m.macroOcc = max(m.macroOcc, 0.8); m.thin = 0.35; m.sheen = 0.3; m.dorsal = 0.0; m.wet = 0.0;
    m.dn = B * (S.y - 0.5) * 0.8;
    return m;
  }

  let isHorn = kind < 10.5; let isClaw = (kind > 10.5 && kind < 11.5) || (kind > 14.5 && kind < 15.5);
  let isSpine = kind > 16.5;

  let gm = select(g_x.x, clamp(L * 1.1, 0.3, 1.2), isSpine);
  let sc = select(select(1.1, 1.5, isClaw), clamp(1.0 / max(gm, 0.4), 0.75, 1.8), isHorn);
  let gf = mix(girth, gm, 0.55);
  let g = fpx * sc * bias;

  let a2_ = hd_wrap(a + 3.14159); let bw = hd_s(1.9, 2.7, abs(a));
  let uvA = vec2f(u, a / TAU * gf) * sc + off;
  var S = hd_tex(uvA, hd_L0, g);
  let uvD = vec2f(u, a * rad) * sc * 0.8 + off.yx;
  var Dm = hd_tex(uvD, hd_L1, g * 0.8);
  ${
    hi
      ? `if (bw > 0.0) {
    S = mix(S, hd_tex(vec2f(u, a2_ / TAU * gf) * sc + off + 0.37, hd_L0, g), bw);
    Dm = mix(Dm, hd_tex(vec2f(u, a2_ * rad) * sc * 0.8 + off.yx + 0.61, hd_L1, g * 0.8), bw);
  }`
      : ''
  }
  let Cr = ${hi ? 'hd_tex(vec2f(u, a * rad) * sc * 0.9 + off * 1.3, hd_L2, g * 0.9)' : 'vec4f(S.x, S.y, S.z, Dm.w)'};
  let fib = S.w - 0.5; let broad = Dm.w - 0.5;
  var dn = (T * (S.x - 0.5) * 0.5 + B * (S.y - 0.5)) * 2.0;
  let up = n.y;
  let far = hd_vis(0.12, fp);

  if (isClaw) {
    let foot = select(0.0, 1.0, r.y < -3.0);
    let fa = abs(a);
    let crest = hd_s(0.3, 0.95, expo + fib * 0.7);
    let worn = hd_s(0.68, 1.15, t + fib * 0.7 + broad * 0.4 + (h1 - 0.5) * 0.2);

    let wob = 0.12 * sin(u * 7.0 + s * 9.0);
    let fur = hd_line((fa - 1.05 - 0.25 * h2 + wob) * rad, 0.011, fp) * hd_s(0.2, 0.4, t) * hd_s(0.97, 0.75, t);
    let fur2 = hd_line((fa - 1.85 + wob) * rad, 0.009, fp) * hd_s(0.25, 0.45, t) * hd_s(0.9, 0.65, t);
    let fur3 = hd_line((fa - 0.5 - wob) * rad, 0.006, fp) * hd_s(0.3, 0.5, t) * hd_s(0.8, 0.6, t) * step(0.4, h3);
    let sp = ${hi ? 'hd_split(u, a, rad, (h3 - 0.5) * 1.2, L * 0.5, L * 1.02, 0.012, s, fp, 1.0) * step(0.45, h4)' : 'vec3f(0)'};
    let R = ${hi ? 'hd_rings(u, a, 0.11, s, fp, 0.5)' : 'vec4f(0.4, 0.0, 0.5, 0.0)'};
    let ra = hd_s(0.75, 0.4, t);

    var c = mix(vec3f(0.022, 0.019, 0.017), vec3f(0.045, 0.038, 0.032), hd_s(0.2, 0.8, t)) * (0.7 + 0.6 * h2);
    c *= max(0.3, 1.0 + 1.8 * fib * gain);
    c *= 1.0 + (R.z - 0.5) * 0.8 * ra;

    let scuff = sat(worn * 0.6 + crest * hd_s(0.3, 0.6, t + broad * 0.5) * 0.5);
    c = mix(c, vec3f(0.095, 0.08, 0.066) * (0.6 + 0.9 * S.w), scuff);
    let scr = sat(Dm.y * 2.0) * hd_s(0.3, 0.55, t);
    c = mix(c, vec3f(0.14, 0.122, 0.1), sat(scr * 0.8 + Dm.z * 0.6 * hd_s(0.45, 0.7, t)));
    c = mix(c, vec3f(0.12, 0.1, 0.085), sp.y * 0.5);
    let cut = max(max(max(fur, fur2 * 0.85), fur3 * 0.7), max(sp.x, R.y * ra * 0.7));
    c *= 1.0 - 0.8 * cut;

    let mudF = (1.0 - hd_s(0.25, 0.55, t)) * 0.9 + hd_s(0.2, -0.8, expo) * 0.5 + cut * 0.25 - worn * 0.7 + (Cr.z - 0.5) * 1.4 + (h3 - 0.5) * 0.4;
    let mud = hd_s(0.5, 0.8, mudF) * mix(0.7, 1.0, foot);
    let mudC = mix(vec3f(0.05, 0.043, 0.038), vec3f(0.1, 0.087, 0.075), hd_s(0.35, 0.8, Cr.z));
    c = mix(c, mudC, mud * 0.8);
    m.alb = c;
    let gloss = sat(0.45 + 0.6 * crest + fib * 1.2) * (1.0 - mud) * (1.0 - cut) * hd_s(0.2, 0.4, t) * (1.0 - 0.5 * worn);
    m.rough = mix(0.85, 0.32, gloss); m.spec = mix(0.2, 1.2, gloss); m.crown = mix(0.2, 1.0, gloss);
    m.glint = 0.6 * gloss * hd_vis(0.08, fp) * (0.6 + 0.6 * h1); m.sheen = 0.6; m.dorsal = 0.0;
    m.wet = 0.3 * gloss;
    m.sunK = 0.7; m.occ = (1.0 - 0.55 * cut); m.shadow = 1.0 - 0.6 * cut; m.fillK = 1.3;
    m.macroOcc = max(m.macroOcc, 0.85);
    let fs_ = (fa - 1.05 - 0.25 * h2 + wob) * rad;
    dn = dn * 1.3 + B * sign(a) * clamp(fs_ / 0.02, -1.0, 1.0) * fur * 0.7 + B * sp.z * sp.x * 0.6 + T * R.w * 0.3 * ra;
    dn = mix(dn, (T * (Cr.x - 0.5) + B * (Cr.y - 0.5)) * 2.5, mud);
    m.dn = dn * rel;
    if (g_x.w > 2.5) {
      let gi = floor((g_x.w - 2.0) / 4.0); let gp = sat(gi / 16.0); let gv = g_x.w - 4.0 - 4.0 * gi; let gw = g_x.z;
      let gh = sat(-gw * 1.5); let gk = sat(gv); let gc = sat(-gv); m.alb *= clamp(1.0 + gw, 0.4, 1.3);
      m.alb = mix(m.alb, m.alb * 1.3, gk * 0.6); m.alb = mix(m.alb, vec3f(0.06, 0.05, 0.042), 0.5 * gc);
      m.occ *= 1.0 - 0.6 * gh; m.shadow *= 1.0 - 0.6 * gh;
      m.sunK *= clamp(1.0 + 0.5 * gw, 0.6, 1.2) * (1.0 + 0.3 * foot * gp);
      m.spec *= 1.0 + 0.35 * foot * gp + 0.15 * gk - 0.3 * gc; m.rough = mix(m.rough, 0.7, 0.6 * gc);
      m.dn *= 1.0 - 0.25 * gp * hd_s(0.2, 0.5, t);
    }
    return m;
  }

  let big = select(0.0, 1.0, isHorn && L > 1.2);
  let wear = select(g_x.x, 0.35 + 0.4 * h1, isHorn);
  let age = select(sat(0.25 + 0.5 * h2 + 0.4 * wear), 0.8, isHorn);

  let ex = select(hd_s(-0.3, 1.0, expo), hd_s(0.3, 1.0, expo), isSpine);
  let pitch = select(clamp(L * 0.13, 0.06, 0.12), select(0.08, 0.1, big > 0.5), isHorn);
  let R0 = hd_rings(u + fib * 0.05 + broad * 0.08, a, pitch, s, fp, ex);
  let brk = hd_s(0.3, 0.65, S.z + 0.3 * broad);
  let R = vec4f(mix(0.35, R0.x, 0.4 + 0.6 * brk), R0.y * (0.5 + 0.6 * (1.0 - brk * 0.6)), R0.z, R0.w * (0.4 + 0.6 * brk));

  var notch = 0.0; var nsl = 0.0;
  if (${hi ? 'isHorn' : 'false'}) {
    let ka = hd_wrap(a - 0.5); let P = pitch * 3.2;
    let np = u / P + 1.3 * hd_n(u / P * 0.5, s + 0.77) + 0.3 * ka * ka + fib * 0.2;
    let ni = floor(np); let nf = np - ni - 0.5; let nh = hd_h(ni, s + 0.31); let span = 0.45 + 0.7 * hd_h(ni, s + 0.57);
    let across = hd_s(span, span * 0.3, abs(ka + (nh - 0.5) * 0.7)) * step(0.35, nh);
    let dd = nf * P;
    notch = hd_line(dd, (0.006 + 0.01 * nh) * across, fp) * across;
    nsl = (hd_g((dd - 0.035) / 0.03) - hd_g((dd + 0.035) / 0.03)) * across * hd_vis(0.08, fp);
  }

  let polAt = select(0.4 + 0.35 * h3, 0.6, isHorn);
  let tt = t + fib * 0.3 + broad * 0.3;
  let pol = hd_s(polAt - 0.2, polAt + 0.35, tt) * (1.0 - 0.7 * broken);
  let ra = (1.0 - 0.85 * pol) * (0.6 + 0.6 * hd_s(0.3, 0.7, Cr.w)) * gain;

  var sp = vec3f(0);
  let wS = select(0.015, 0.02, isHorn) * clamp(L, 0.5, 1.2);
  if (isHorn || h4 > 0.45 || broken > 0.5) {
    let sa = select(1.5, (h3 - 0.5) * 0.7, isHorn);
    sp = hd_split(u, a, rad, sa, L * (0.5 + 0.2 * h2), L * 0.98, wS, s, fp, 0.8);
    ${
      hi
        ? `if (isHorn) {
      let a1s = -0.7 - 0.3 * h4;
      let q = hd_split(u, a, rad, a1s, L * (0.12 + 0.1 * h1), L * (0.55 + 0.15 * h2), wS, s + 0.13, fp, 0.0);
      let q2 = hd_split(u, a, rad, a1s + max(0.0, u / L - 0.3) * 2.5, L * 0.3, L * 0.5, wS * 0.65, s + 0.29, fp, 0.0);
      let q3 = hd_split(u, a, rad, 0.8 + 0.4 * h2, L * 0.25, L * 0.6, wS * 0.8, s + 0.41, fp, 0.0);
      if (q.x + q.y > sp.x + sp.y) { sp = q; } if (q2.x + q2.y > sp.x + sp.y) { sp = q2; } if (q3.x + q3.y > sp.x + sp.y) { sp = q3; }
    } else {
      let q = hd_split(u, a, rad, -1.5 + (h2 - 0.5), L * 0.3, L * 0.85, wS, s + 0.13, fp, 0.3 * broken);
      if (q.x + q.y > sp.x + sp.y) { sp = q; }
    }`
        : ''
    }
  }

  let ker = mix(lk_keratin(), lk_dorsal(), select(0.5, 0.55, isHorn));
  let pale = lk_tip();
  var c = ker * select(0.7 + 0.6 * h1, 1.15, isHorn);
  let season = hd_n(u / (pitch * 5.0) + 0.3 * sin(a + s * 9.0) + fib * 0.5, s + 0.5);
  let bandK = (season - 0.5) * 0.5 + (R.z - 0.5) * 0.25;
  c *= 1.0 + bandK * ra;
  c *= max(0.4, 1.0 + fib * 1.10 * (1.0 - 0.4 * pol));
  c *= 1.0 + (R.x - 0.4) * 0.3 * ra;

  let bleach = sat(pol * select(0.4 + 0.45 * wear, 0.6, isHorn) + ex * hd_s(0.1, 0.6, tt) * select(0.45, 0.25, isHorn) * (0.6 + 0.4 * wear) + 0.1 * hd_s(0.2, 0.9, up) * hd_s(0.1, 0.5, t));
  c = mix(c, pale * select(0.75 + 0.35 * h4, 0.85, isHorn) * (0.8 + 0.4 * S.w), bleach * 0.8);

  let streakA = select(sign(a + 1e-4) * (1.3 + 0.8 * (h2 - 0.5)), 0.2 + 0.6 * (h4 - 0.5), isHorn);
  let sd = hd_wrap(a - streakA - 0.25 * sin(u * 2.0 + s * 5.0)) + fib * 1.2;
  let streak = hd_s(0.5, 0.1, abs(sd)) * hd_s(0.1, 0.35, t) * hd_s(1.05, 0.75, t + broad * 0.3) * select(0.7 * step(0.35, h3), 0.45, isHorn);
  c = mix(c, ker * vec3f(0.55, 0.53, 0.53), streak * gain);
  if (isSpine) { c *= mix(0.68, 1.1, hd_s(0.3, 0.97, abs(expo) + fib * 1.0 + 0.35 * pol - 0.25 * step(expo, 0.0))); }

  let hit = sat(ex * 1.2 + 0.15) * hd_s(0.1, 0.4, t) * (0.4 + 0.8 * age);
  let chip = sat(Dm.z * 1.6) * sat(hit);
  c = mix(c, pale * 0.95, chip * 0.4);
  let scr = sat(Dm.y * 1.5) * sat(0.2 + ex + pol * 0.5) * hd_s(0.15, 0.4, t);
  c = mix(c, pale * 1.05, scr * 0.4);
  c = mix(c, pale, sp.y * 0.4);
  let fine = sat(Dm.x * 1.4) * (1.0 - 0.6 * pol) * (0.4 + 0.6 * age);
  let cut = max(sp.x, fine * 0.8);
  let groove = sat(R.y * ra * 0.6 + notch * (1.0 - 0.6 * pol));
  c *= (1.0 - 0.4 * groove) * (1.0 - 0.8 * cut);

  let grime = sat(hd_s(0.45, 0.05, t) * 0.6 + (Cr.w - 0.5) * 1.0 + 0.3 * hd_s(0.0, -0.8, up)) * (1.0 - pol);
  c *= 1.0 - 0.3 * grime;

  let raw = broken * hd_s(0.86, 0.95, t + fib * 0.15);
  c = mix(c, pale * vec3f(1.1, 1.02, 0.9) * (0.6 + 0.8 * S.w), raw * 0.7);

  let crustW = select(0.0, 1.0, isHorn) * hd_s(0.5, 0.8, hd_s(0.5, 0.1, t) * 0.75 + (Cr.z - 0.5) * 1.1 - 0.3 * ex + 0.2 * broad) * (1.0 - pol);
  c = mix(c, ker * 1.15 * (0.7 + 0.6 * Cr.z), crustW * 0.5);

  let hollow = sat(groove + (0.4 - S.z) * 2.0 + fine * 0.5);
  let ash = sat((hollow * 0.6 + hd_s(0.45, 0.1, t) * 0.4) * hd_s(-0.1, 0.7, up) * hd_s(0.35, 0.7, Cr.z + 0.15 * (h2 - 0.5))) * (1.0 - pol);
  c = mix(c, vec3f(0.06, 0.055, 0.05), ash * 0.45);

  let rootw = 1.0 - hd_s(0.0, select(0.25, 0.14, isHorn), t + broad * 0.25 + fib * 0.15);
  if (rootw > 0.0) {
    ${
      hi
        ? `var w = pow(abs(n), vec3f(4.0)); w /= (w.x + w.y + w.z);
    let Sc = tri(r, w, 1.5, 2, g_dx, g_dy);
    let skinC = lk_dorsal() * 1.1 * (0.7 + 0.5 * Sc.w) * (0.85 + 0.3 * o4);
    c = mix(c, skinC, rootw);
    dn = mix(dn, Sc.xyz * 0.3, rootw);`
        : `c = mix(c, lk_dorsal() * (0.8 + 0.5 * Cr.z), rootw);`
    }
  }
  m.alb = max(c, vec3f(0.004)) * lk_kerK();

  let live = 1.0 - rootw;
  let gloss = sat(pol * 0.9 + ex * 0.35 + (R.x - 0.4) * 1.0 * ra + (h3 - 0.5) * 0.3) * (1.0 - sat(cut + groove + ash + grime * 0.6 + chip * 0.7 + raw + crustW)) * live;
  m.rough = clamp(mix(0.75, 0.36, gloss) + 0.15 * fib - 0.1 * (lk_kerGloss() - 1.0), 0.34, 0.95);
  m.spec = mix(0.15, 0.85, gloss) * lk_kerGloss(); m.crown = 0.15 + 0.75 * gloss;
  m.glint = 0.3 * gloss * gloss * far; m.sheen = 0.5 * (1.0 - gloss) * live; m.dorsal = 1.0;
  m.occ = (1.0 - 0.6 * cut) * (1.0 - 0.35 * groove) * (0.8 + 0.2 * sat(S.z * 1.5));
  m.macroOcc *= 0.85;
  m.thin = 0.15 * pol + 0.2 * select(0.0, hd_s(0.6, 1.0, abs(expo)), isSpine);

  let cav = (R.x - 0.35) * ra;
  let lit = dot(T, Lr) * (R.w * ra + nsl) ;
  m.shadow = clamp(1.0 - 0.4 * groove - 0.6 * cut - 0.25 * sat(-cav * 2.0), 0.3, 1.0);
  m.sunK = mix(select(0.68, 0.64, isHorn) * select(0.85 + 0.3 * h1, 1.0, isHorn) * clamp(1.0 + 0.4 * cav + 0.5 * lit, 0.6, 1.5) * (1.0 + 0.1 * pol), 0.8, rootw);
  let dmg = (T * (Cr.x - 0.5) + B * (Cr.y - 0.5)) * (1.0 * sat(chip + fine + ash) + 2.0 * crustW);
  m.dn = (dn * (1.0 - 0.6 * pol) * 1.3 + (T * (R.w * 0.6 * ra + nsl * 0.6) + dmg + B * sp.z * max(sp.x, sp.y * 0.5) * 0.9) * live) * rel;
  return m;
}

fn hd_eye(r_in: vec3f, a1: vec4f, fp: f32, Lr: vec3f) -> HideM {
  var m: HideM; m.shadow = 1.0; m.sunK = 1.0; m.occ = 1.0; m.macroOcc = 1.0; m.crown = 0.5;
  let r = snoutUndo(r_in);
  let fe = fcEye(r);
  let e = vec2f(fe.x, fe.y + 0.006) * 7.5; let front = step(0.0, fe.z);
  let rr = length(e * vec2f(0.92, 1.0)) + (1.0 - front);
  let an = atan2(e.y, e.x); let aa = clamp(fp * 7.5, 0.03, 0.22);
  let side = select(0.0, 0.5, r.x < 0.0);
  let g = fp * 7.5 * 0.4;
  let S = hd_tex(vec2f(rr * 0.35, an / TAU) + side, hd_L0, g * 0.6);
  ${hi ? 'let Dm = hd_tex(e * 0.35 + 0.2 + side, hd_L1, g * 0.7);\n  let Cr = hd_tex(e * 0.4 + side, hd_L2, g * 0.8);' : 'let Dm = vec4f(0.0, 0.0, 0.0, 0.5); let Cr = vec4f(0.5, 0.5, S.z, S.w);'}
  let fib = S.w;

  var c = mix(vec3f(0.7, 0.36, 0.03), vec3f(0.34, 0.1, 0.01), smoothstep(0.18, 0.66, rr + (fib - 0.5) * 0.35));
  c *= 0.55 + 0.9 * fib;
  let coll = hd_g((rr - 0.3 + (fib - 0.5) * 0.15) / 0.06);
  c = mix(c, vec3f(0.7, 0.42, 0.06), coll * 0.5);

  let ret = sat(Dm.x * 1.8 + Dm.y * 1.2 + Dm.z * 0.8 + hd_s(0.6, 0.78, Cr.z) * 0.7);
  c = mix(c, vec3f(0.06, 0.025, 0.006), ret * 0.7);

  let bar = hd_s(0.15 + aa * 0.7, 0.06, abs(e.y + 0.02 + (fib - 0.5) * 0.1)) * hd_s(0.08, 0.25, abs(e.x));
  c = mix(c, vec3f(0.04, 0.016, 0.005), bar * 0.9);

  c *= 0.5 + 1.0 * smoothstep(0.3, -0.4, e.y);
  let haze = hd_s(0.6, 0.1, rr) * (0.02 + 0.3 * side) * (0.6 + 0.8 * Dm.w);
  c = mix(c, vec3f(0.35, 0.32, 0.26), haze);

  let limb = smoothstep(0.64 - aa * 0.5, 0.72 + aa * 0.5, rr);
  let globe = mix(vec3f(0.01, 0.007, 0.005), vec3f(0.13, 0.07, 0.035), hd_s(0.85, 1.15, rr) * (0.5 + Cr.w));
  c = mix(c, globe * (1.0 - 0.6 * sat(Dm.x * 2.0)), limb);
  let pw = max(0.15 * (1.0 - 0.6 * sat(abs(e.y) / 0.6)), aa * 1.0);
  let pup = 1.0 - smoothstep(1.0 - aa * 1.2, 1.0 + aa * 1.2, length(vec2f(e.x / pw, e.y / 0.58)));
  c = mix(c, vec3f(0.003) + vec3f(0.05) * haze, pup);
  let ld = fcLid(fe); let shade = smoothstep(-0.04, 0.0, ld);
  let top = smoothstep(0.1, 0.6, e.y);
  c *= (1.0 - 0.6 * shade) * (1.0 - 0.5 * top);
  m.alb = c * 1.15; m.fillK = 1.0;
  let gr = max(0.06, aa * 0.45);
  let gl = (1.0 - smoothstep(gr * 0.4, gr * 1.1, length(e - vec2f(0.24, 0.2)))) * front * (0.2 / (0.1 + gr)) * 1.3;
  let tear = hd_g((ld + 0.01) / max(0.006, fp * 0.4)) * step(fe.y, -0.02) * (0.4 + 0.8 * Cr.w);
  m.glint = gl + 0.08 * tear * front;
  m.rough = 0.1; m.wet = (1.0 - 0.7 * shade) * (0.15 + 0.2 * Cr.w); m.spec = 0.25; m.sheen = 0.0;
  return m;
}
`;
};
