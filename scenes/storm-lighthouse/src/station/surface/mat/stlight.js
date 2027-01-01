import stgeo from './stgeo.js';

const f = (x) => (+x).toFixed(3);

const has = (mod, re) => {
  try {
    return re.test(mod.code ? String(mod.code({})) : '');
  } catch (e) {
    return false;
  }
};

function stats(g) {
  const d = { flow: [0.3, 0.7], sky: [0.25, 0.7], skyW: 1, top: 17, c: [16, -24], bare: 0, key: 0, turf: 0 };
  if (!g?.f || !g.nv) return d;
  const F = [],
    K = [],
    Y = [];
  const step = Math.max(1, Math.floor(g.nv / 30000));
  let cx = 0,
    cz = 0,
    cw = 0,
    occ = 0,
    kmin = 255,
    kmax = 0,
    tLow = 0,
    nLow = 0,
    tAll = 0;
  for (let i = 0; i < g.nv; i += step) {
    const y = g.f[i * 8 + 1];
    if (y < 0.5) continue;
    const cav = g.b[i * 32 + 27] / 255,
      vao = g.b[i * 32 + 31] / 255,
      ka = g.b[i * 32 + 28];
    const tf = g.b[i * 32 + 30] / 255;
    tAll += tf;
    if (y < 4) {
      tLow += tf;
      nLow++;
    }
    kmin = Math.min(kmin, ka);
    kmax = Math.max(kmax, ka);
    F.push(g.f[i * 8 + 4] - 1000);
    K.push(Math.min(1, Math.max(0, (vao - 0.45) / 0.75)));
    Y.push(y);
    cx += g.f[i * 8] * y;
    cz += g.f[i * 8 + 2] * y;
    cw += y;
    occ +=
      (1 - 0.45 * cav) *
      (0.7 * vao + 0.3) *
      (1 - 0.3 * cav) *
      Math.min(1.15, Math.max(0.55, (Math.max(vao, 0.3) / 0.85) ** 1.2));
  }
  if (!Y.length) return d;
  const pc = (A, p) => A[Math.floor(p * (A.length - 1))];
  for (const A of [F, K, Y]) A.sort((a, b) => a - b);
  const lo = Math.min(pc(F, 0.7), 0.85);
  const klo = Math.min(pc(K, 0.1), 0.5),
    khi = Math.max(pc(K, 0.6), klo + 0.15);
  const bare = Math.min(1, Math.max(0, (occ / Y.length - 1.0) / 0.12));
  return {
    flow: [lo, Math.min(1, Math.max(pc(F, 0.97), lo + 0.12))],
    sky: [klo, khi],
    skyW: Math.min(1, Math.max(0, (pc(K, 0.6) - pc(K, 0.1)) / 0.2)),
    top: Math.max(8, pc(Y, 0.97)),
    c: [cx / cw, cz / cw],
    bare,
    key: kmax - kmin > 60 ? 1 : 0,
    turf: tAll > 0 && tLow / Math.max(nLow, 1) < 0.05 ? 1 : 0,
  };
}

export default {
  name: 'stlight',
  knobs: { stLRun: 1.5, stLDbg: 0 },
  genLib: /* wgsl */ `
//
fn stLThread(uv: vec2f, n: i32, s: i32, wid: f32, keep: f32) -> f32 {
  let p = uv.x * f32(n); let i = i32(floor(p));
  var best = 0.0;
  for (var k = -1; k <= 1; k++) {
    let c = i + k; let cw = ((c % n) + n) % n;
    let a = h3(vec3i(cw, 1, s)); let b = h3(vec3i(cw, 2, s));
    if (b.z > keep) { continue; }
    let ph = a.y * TAU;
    let wig = sin(uv.y * TAU * (1.0 + floor(b.x * 2.0)) + ph) * 0.4 + sin(uv.y * TAU * (4.0 + floor(b.y * 3.0)) + ph * 2.3) * 0.12;
    let d = abs(p - (f32(c) + 0.1 + 0.8 * a.x + wig));
    let len = 0.5 + 0.5 * sin(uv.y * TAU * (1.0 + floor(a.z * 2.0)) + b.y * TAU);
    let w = wid * (0.5 + 0.9 * b.x * b.x) * (0.65 + 0.35 * len);
    best = max(best, saturate(1.0 - d / max(w, 1e-3)) * (0.6 + 0.4 * a.z) * (0.35 + 0.65 * smoothstep(0.0, 0.6, len)));
  }
  return best;
}
`,
  layers: [
    {
      key: 'tex',
      k: 20,
      code: /* wgsl */ `
    //
    let q = vec2f(uv.x + fbm(uv, vec2i(4, 6), 3, 2101) * 0.02 + fbm(uv, vec2i(12, 16), 2, 2110) * 0.006, uv.y);
    let grp = saturate(0.5 + fbm(uv, vec2i(5, 1), 3, 2104) * 3.2);
    let s1 = stLThread(q, 18, 2102, 0.36, 0.75);
    let s2 = stLThread(q + vec2f(0.37, 0.11), 40, 2103, 0.42, 0.8);
    //
    let bund = saturate(0.5 + fbm(q + 0.13, vec2i(20, 3), 4, 2111) * 2.4);
    let fib = saturate(0.5 + fbm(q, vec2i(96, 8), 3, 2105) * 2.6);
    let blot = saturate(0.5 + fb(uv + w1 * 0.08, 6, 5, 2106) * 2.2);
    let pulse = saturate(0.5 + fbm(uv, vec2i(32, 6), 4, 2107) * 2.6 + fbm(uv + 0.5, vec2i(64, 12), 2, 2108) * 0.9);
    let fine = saturate(0.5 + fbm(uv + 0.7, vec2i(64, 10), 3, 2109) * 2.8);
    c = vec3f(saturate(max(max(s1, s2 * 0.85), smoothstep(0.55, 1.0, bund) * 0.6)), blot, pulse); r = grp; h = fib; m = fine;`,
    },
  ],
  build(env) {
    const mods = env.prev?.mods || [];
    const prev = mods.map((b) => b.mod.name);
    const imp = (env.services?.impacts || env.WORLD?.impacts || [])
      .filter((e) => Number.isFinite(e.t))
      .slice(0, 6)
      .map((e) => [e.pos ? e.pos[0] : e.x || 0, e.pos ? e.pos[2] : e.z || 0, e.t, Math.max(e.radius || 24, 10)]);
    const st = stats(env.world?.info?.stoneRock);
    const turf = has(stgeo, /\bturf\s*:/) && st.turf > 0;
    const surf = mods.some((b) => b.mod.name !== 'stgeo' && /gRock\.turf/.test(b.wgsl || ''));
    return {
      turf,
      surf,
      st,
      hist: prev.includes('history'),
      wash: prev.includes('finish'),
      imp,
      loop: env.WORLD?.loop || 24,
    };
  },
  code: (B0) => {
    const B = { st: stats(null), ...B0 };
    const S = B.st;
    return /* wgsl */ `
fn stLWash(xz: vec2f) -> vec4f { ${B.wash ? 'return finish_wash(xz);' : 'return vec4f(0.0);'} }
fn stLLand(xz: vec2f) -> f32 { ${B.hist ? 'return histFetch(xz, 3).w;' : 'return -length(xz - ST_O.xz) * 0.3;'} }

fn stLAfter(P: vec3f, t: f32) -> f32 {
  var e = 0.0;
  ${(B.imp || [])
    .map(
      ([x, z, t, r]) => `{ let d = distance(P.xz, vec2f(${f(x)}, ${f(z)}));
    let a0 = t - ${f(t - 0.5)} - d / 30.0 - max(14.0 - P.y, 0.0) / 8.0; let a = a0 - ${f(B.loop)} * floor(a0 / ${f(B.loop)});
    e = max(e, smoothstep(0.0, 0.8, a) * exp(-max(a - 1.2, 0.0) / 2.4) * (1.0 - smoothstep(3.0, 4.5, a)) * (1.0 - smoothstep(${f(r * 1.5)}, ${f(r * 3.2)}, d))); }`,
    )
    .join('\n  ')}
  return e;
}

fn stRunoff(P: vec3f, N: vec3f, n: vec3f, fp: f32, rock: f32) -> vec2f {
  if (su.stLRun <= 0.0 || P.y >= 20.0 || rock <= 0.02) { return vec2f(0.0); }
  let flowN = smoothstep(${f(S.flow[0])}, ${f(S.flow[1])}, gRock.flow);
  let lowW = 1.0 - smoothstep(9.0, 15.0 + 3.0 * gRock.expo, P.y);
  let path = max(flowN, smoothstep(0.3, 0.9, gRock.run) * 0.7) * rock;
  if (path <= 0.02 || lowW <= 0.0) { return vec2f(0.0); }
  let t = frame.camPos.w;
  let o2 = N.xz / max(length(N.xz), 1e-3);
  let wa = stLWash(P.xz - o2 * 2.5); let wb = stLWash(P.xz + o2 * 2.5);
  let damp = saturate(max(wa.x, wb.x));
  let live = saturate(smoothstep(0.03, 0.8, max(wa.w, wb.w * 0.7)) * 0.8 + smoothstep(0.8, 4.5, max(length(wa.yz), length(wb.yz) * 0.7)) * 0.4);
  let after = stLAfter(P, t);
  let h0 = stLLand(P.xz);
  let g = -vec2f(stLLand(P.xz + vec2f(5.0, 0.0)) - h0, stLLand(P.xz + vec2f(0.0, 5.0)) - h0) + (P.xz - ST_O.xz) * 0.01;
  let ax = vec2f(0.97, 0.24); let bx = vec2f(-0.24, 0.97);
  let useB = abs(dot(g, ax)) > abs(dot(g, bx)) * 1.25;
  let rel2 = (P.xz - ST_O.xz) * vec2f(0.6, 1.0);
  let tile = 28.0;
  let uv = vec2f(select(dot(P.xz, ax), dot(P.xz, bx) + 17.3, useB), (P.y - 0.3 * length(rel2)) * 0.6) / tile;
  let lod = max(log2(fp * 1024.0 / tile) - 0.5, 0.0);
  let S0 = textureSampleLevel(texA, sampRepeat, uv, stlight_tex, lod);
  let supply = saturate(0.1 + 0.15 * damp + 0.5 * live + 1.0 * after);
  let runD = saturate(path * supply * lowW * mix(0.3, 1.3, smoothstep(0.35, 0.7, S0.a)) * 1.8);
  if (runD <= 0.02) { return vec2f(0.0); }
  let fib = textureSampleLevel(texB, sampRepeat, uv, stlight_tex, lod).b;
  let m1 = textureSampleLevel(texA, sampRepeat, uv + vec2f(0.21, fract(t * (3.0 / 24.0))), stlight_tex, lod).b;
  let m2 = textureSampleLevel(texB, sampRepeat, vec2f(uv.x * 1.5 + 0.6, uv.y * 1.5 + fract(t * (7.0 / 24.0))), stlight_tex, lod).a;
  let runP = saturate((m1 * 0.6 + m2 * 0.4 - 0.5) * 2.4 + 0.5);
  let steep = 1.0 - smoothstep(0.6, 0.95, mix(N.y, n.y, 0.5));
  let core = smoothstep(0.35, 0.9, path + (fib - 0.5) * 0.6 + (S0.r - 0.3) * 0.5);
  let body = max(core * smoothstep(0.3, 0.7, fib * 0.6 + m2 * 0.4 + 0.1), smoothstep(0.3, 0.7, S0.r) * path);
  let runC = saturate(body * mix(0.5, 1.3, runP)) * smoothstep(0.05, 0.6, runD) * mix(0.3, 1.0, steep);
  return vec2f(saturate(runC * mix(0.15, 0.5, runP) * su.stLRun), runP);
}
`;
  },
};
