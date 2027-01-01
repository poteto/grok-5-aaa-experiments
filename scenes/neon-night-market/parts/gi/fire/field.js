export const f5 = (x) => (+x).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f5).join(', ')})`;
export const SLABS = 4,
  MAXK = 4;

export function layout(H) {
  const G = H.grids,
    nx = G.reduce((s, g) => s + g.n[0], 0),
    ny = Math.max(...G.map((g) => g.n[1])),
    nz = Math.max(...G.map((g) => g.n[2]));
  let x = 0;
  const off = G.map((g) => {
    const o = x;
    x += g.n[0];
    return o;
  });
  return { size: [nx, ny, nz * SLABS], nz, off };
}

export const COMMON = (L) => /* wgsl */ `
fn gfLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
//
//
fn gfLobe(c: f32, s: f32) -> f32 {
  let s2 = s * s * s; return mix(max(0.0, 0.25 + 0.5 * s * c + 0.3125 * s2 * (1.5 * c * c - 0.5)), max(c, 0.0), 0.6);
}
`;

export function readWGSL(H, L, tex = 'gfT', smp = 'gfS', U = 'gfU') {
  const Y = layout(H),
    [A, B] = H.grids,
    S = Y.size;
  const g = (G, i, nm) => `
fn gf${nm}Q(p: vec3f) -> vec3f { return clamp((p - ${v3(G.lo)}) / ${f5(G.cell)}, vec3f(0.5), ${v3(G.n)} - 0.5) + vec3f(${f5(Y.off[i])}, 0, 0); }
fn gf${nm}(q: vec3f, k: f32) -> vec4f { return textureSampleLevel(${tex}, ${smp}, (q + vec3f(0, 0, k * ${f5(Y.nz)})) / ${v3(S)}, 0.0); }
`;
  const hiA = A.lo.map((v, k) => v + A.n[k] * A.cell),
    hiB = B.lo.map((v, k) => v + B.n[k] * B.cell);
  return (
    COMMON(L) +
    g(A, 0, 'A') +
    g(B, 1, 'B') +
    /* wgsl */ `
struct GfL { E: vec3f, l: vec3f, s: f32, vis: f32, B: vec3f, k: f32 };
fn gfIn(p: vec3f) -> f32 { let e = min(p - ${v3(A.lo)}, ${v3(hiA)} - p); return smoothstep(${f5(A.cell)}, ${f5(A.cell * 4)}, min(e.x, min(e.y, e.z))); }
fn gfEdge(p: vec3f) -> f32 { let e = min(p - ${v3(B.lo)}, ${v3(hiB)} - p); return smoothstep(0.0, 0.8, min(e.x, e.z)); }
//
fn gfFar(p: vec3f) -> f32 { return 1.0 - smoothstep(4.0, 7.0, distance(p, ${v3(A.lo.map((v) => v + 0.48))})); }
fn gfFetch(p: vec3f, n: vec3f, k: f32) -> vec4f {
  let w = gfIn(p);
  if (w >= 1.0) { return gfA(gfAQ(p + n * ${f5(A.cell * 0.6)}), k); }
  let b = gfB(gfBQ(p + n * ${f5(B.cell * 0.6)}), k);
  if (w <= 0.0) { return b; }
  return mix(b, gfA(gfAQ(p + n * ${f5(A.cell * 0.6)}), k), w);
}
fn gfOn() -> bool { return ${U}.c.w > 0.0; }
//
fn gfGet(p: vec3f, n: vec3f) -> GfL {
  var o: GfL; o.l = vec3f(0, 1, 0);
  if (!gfOn()) { return o; }
  let edge = gfEdge(p); if (edge <= 0.0) { return o; }
  let a = gfFetch(p, n, 0.0); let b = gfFetch(p, n, 1.0); let c = gfFetch(p, n, 2.0);
  let len = length(b.xyz);
  o.E = a.rgb * edge; o.s = min(len, 1.0);
  o.l = select(normalize(${U}.c.xyz - p + vec3f(0, 1e-4, 0)), b.xyz / max(len, 1e-5), len > 1e-3); o.vis = b.w;
  o.B = c.rgb * edge; o.k = a.w;
  return o;
}
//
fn giFireAt(p: vec3f, n: vec3f) -> vec3f { let o = gfGet(p, n); return o.E * (gfLobe(dot(n, o.l), o.s) * o.k) + o.B; }
//
fn giFireVol(p: vec3f) -> vec3f {
  if (!gfOn()) { return vec3f(0); }
  let a = gfFetch(p, vec3f(0), 0.0); return (a.rgb * a.w + gfFetch(p, vec3f(0), 2.0).rgb * 4.0) * (0.0795775 * gfEdge(p));
}
`
  );
}

export function depthWGSL(H, tex = 'gfD') {
  const R = H.dres;
  return /* wgsl */ `
fn gfOct(d: vec3f) -> vec2f {
  var q = d.xz / (abs(d.x) + abs(d.y) + abs(d.z) + 1e-9);
  if (d.y < 0.0) {
    q = (1.0 - abs(q.yx)) * select(vec2f(-1), vec2f(1), q >= vec2f(0));
  }
  return q * 0.5 + 0.5;
}
fn gfTap(a: i32, t: vec2i, L: f32) -> f32 { return step(L, textureLoad(${tex}, clamp(t, vec2i(0), vec2i(${R - 1})), a, 0).r); }
//
fn gfRay(a: i32, o: vec3f, p: vec3f, bias: f32) -> f32 {
  let v = p - o; let L = length(v); let uv = gfOct(v / max(L, 1e-5)) * ${f5(R)} - 0.5; let b = floor(uv); let fr = uv - b;
  let t = vec2i(b); let z = L - bias - L * ${f5(3.0 / R)};
  return mix(mix(gfTap(a, t, z), gfTap(a, t + vec2i(1, 0), z), fr.x), mix(gfTap(a, t + vec2i(0, 1), z), gfTap(a, t + vec2i(1, 1), z), fr.x), fr.y);
}
`;
}

export const CURVE = `fn gfCurve(E: f32) -> f32 { let k = gfU.e.w; let x = max(E - k, 0.0); return select(1.0, (k + x / (1.0 + x * gfU.f.w)) / max(E, 1e-6), E > k); }
`;
export const directWGSL = (H) => /* wgsl */ `
struct GfD { E: vec3f, F: vec3f, l: vec3f, vis: f32, back: vec3f, un: f32 };
//
fn gfDirect(p: vec3f, n: vec3f, n0: vec3f) -> GfD {
  var o: GfD; var V = vec3f(0); var un = 0.0; var sw = 0.0; let q = p + n0 * 0.01;
  for (var a = 0; a < ${H.K}; a++) { let A = gfU.l[a * 2]; let I = gfU.l[a * 2 + 1].rgb * gfU.m.w; let li = gfLum(I); if (li <= 1e-5) { continue; }
    let dv = A.xyz - p; let d2 = dot(dv, dv); let l = dv * inverseSqrt(max(d2, 1e-8));
    let at = mix(1.0, gfU.m.y, smoothstep(0.0, 0.8, -l.y)) * mix(1.0, gfU.m.z, smoothstep(0.0, 0.8, l.y)) / (d2 + A.w * A.w);
    let w = clamp(A.w * inverseSqrt(max(d2, 1e-4)), 0.02, 0.6); let c = dot(n, l);
    let cs = select(max(c, 0.0), (c + w) * (c + w) / (4.0 * w), abs(c) < w);
    un += li * at;
    let v = gfRay(a, gfU.a[a].xyz, q, 0.01);
    let e = I * (at * v); o.F += e; o.E += e * cs; o.back += e * max(-c, 0.0); V += l * (li * at * v); sw += li * at * v; }
  o.un = un; o.vis = sw / max(un, 1e-9); o.l = select(n, V / max(length(V), 1e-9), sw > 1e-9);
  return o; }
`;

export const USTRUCT = `struct GfU { c: vec4f, t: vec4f, x: vec4f, m: vec4f, k: array<vec4f, 4>, e: vec4f, f: vec4f, r: vec4f, o: vec4f, a: array<vec4f, 16>, l: array<vec4f, 32>, q: array<vec4f, 32> };\n`;

export const ratioWGSL = (U = 'gfU') => /* wgsl */ `
fn gfRatio(p: vec3f, a: i32, b: i32, w: f32) -> vec3f {
  //
  let r = gfFetch(p, vec3f(0), 3.0); let c = gfFetch(p, vec3f(0), 2.0).a;
  let ra = r[a] + (1.0 - c) * ${U}.k[a].w; let rb = r[b] + (1.0 - c) * ${U}.k[b].w;
  return mix(ra * ${U}.k[a].rgb, rb * ${U}.k[b].rgb, w);
}
`;
