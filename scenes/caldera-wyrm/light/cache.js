import { LAYERS, L0, SURGE_WGSL, surgePhase } from './bake.js';
const f = (x) => (+x).toFixed(4);

const packG = `@in ro acc: array<vec4f>; @in uniform U: vec4f; @out texA o: rgba16float; @in tex hn;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(U.x); let ip = vec2i(id.xy); if (ip.x >= n || ip.y >= n) { return; } let L = i32(U.y);
  var a = array<vec4f, 4>(); var ws = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let q = clamp(ip + vec2i(i, j), vec2i(0), vec2i(n - 1)); let w = f32((2 - abs(i)) * (2 - abs(j)));
    let k = u32(q.y * n + q.x) * 4u; for (var c = 0u; c < 4u; c++) { a[c] += acc[k + c] * w; } ws += w; } }
  for (var c = 0u; c < 4u; c++) { a[c] /= ws; }
  textureStore(o, ip, L, vec4f(min(a[0].rgb, vec3f(500)), sat(a[0].w)));
  let nn = textureLoad(hn, ip, 0).yz;
  textureStore(o, ip, L + 1, vec4f(a[1].xyz / max(a[1].w, 1e-9), nn.x));
  textureStore(o, ip, L + 2, vec4f(min(a[3].yzw, vec3f(50)), nn.y));
}`;

const relightV =
  SURGE_WGSL +
  `@in ro acc: array<vec4f>; struct RU { ph: vec4f, g: vec4f }; @in uniform U: RU; @out tex3 o: rgba16float;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(U.g.w); if (id.x >= n || id.y >= n || id.z >= ${LAYERS}u) { return; }
  let k = ((id.z * n + id.y) * n + id.x) * 4u;
  let a = acc[k]; let d = acc[k + 1u]; let iw = 1.0 / max(d.w, 1e-9); let st = acc[k + 3u];
  let m = l_relight(acc[k + 2u] * iw, st.x * iw, U.ph.xy, U.ph.zw, U.g.x);
  textureStore(o, id, vec4f(min(a.rgb * m * U.g.y, vec3f(500)), a.w));
  textureStore(o, id + vec3u(n, 0, 0), vec4f(d.xyz * iw, m));
  textureStore(o, id + vec3u(2u * n, 0, 0), vec4f(min(st.yzw * U.g.z, vec3f(50)), 1));
}`;

export async function makeCache(g, levels, vol) {
  const [pg, rv] = await Promise.all([g.compute('light/pack', packG), g.compute('light/relight', relightV)]);
  const n = levels[0].grid.n,
    G = g.tex(n, n, 'rgba16float', { layers: 3 * levels.length });
  levels.forEach((L, i) => {
    const u = g.ubo(16);
    g.d.queue.writeBuffer(u, 0, new Float32Array([n, 3 * i, 0, 0]));
    g.dispatch(pg, { hn: L.N, acc: L.acc, U: u, o: G }, n / 8, n / 8);
  });
  const vn = vol.n,
    V = g.tex(3 * vn, vn, 'rgba16float', { d3: LAYERS });
  const U = g.ubo(32),
    u = new Float32Array(8),
    bind = rv.bind({ acc: vol.acc, U, o: V });
  return {
    G,
    V,
    n,
    levels,
    vol,
    set(t, lava, bounce) {
      const s = surgePhase(t);
      u.set(s.ph);
      u.set([s.vent, lava, bounce, vn], 4);
      g.d.queue.writeBuffer(U, 0, u);
    },
    encode(p) {
      p.setPipeline(rv.pipe);
      p.setBindGroup(0, bind);
      p.dispatchWorkgroups(Math.ceil(vn / 4), Math.ceil(vn / 4), LAYERS / 4);
    },
  };
}

const v4 = (gr) => `vec4f(${f(gr.c[0])}, ${f(gr.c[1])}, ${f(1 / gr.size)}, ${f(gr.size / gr.n)})`;
export const cacheWgsl = (levels, vol) => /* wgsl */ `
@in texA l_tG; @in tex3 l_tV; @in tex l_tBase;
${levels.map((L, i) => `const l_G${i} = ${v4(L.grid)};`).join('\n')}
const l_VG = ${v4(vol)};
struct l_V { c: vec3f, vis: f32, m: vec3f, k: f32, w: f32, st: vec3f };
fn l_edge(uv: vec2f, a: f32) -> f32 { let e = abs(uv - 0.5) * 2.0; return 1.0 - smoothstep(a, 0.97, max(e.x, e.y)); }
fn l_vol(p: vec3f) -> l_V {
  var o: l_V; let uv = (p.xz - l_VG.xy) * l_VG.z + 0.5; o.w = l_edge(uv, 0.8); o.vis = 1.0; o.k = 1.0;
  if (o.w <= 0.0) { return o; }
  let c = clamp(uv, vec2f(${f(0.5 / vol.n)}), vec2f(${f(1 - 0.5 / vol.n)}));
  let dz = max(p.y - textureSampleLevel(l_tBase, sLin, c, 0.0).x - 2.0, 0.0);
  let k = log2(dz / ${f(L0)} + 1.0) / 0.75; let z = (min(k, ${f(LAYERS - 1)}) + 0.5) / ${f(LAYERS)};
  let a = textureSampleLevel(l_tV, sLin, vec3f(c.x / 3.0, c.y, z), 0.0);
  let b = textureSampleLevel(l_tV, sLin, vec3f((c.x + 1.0) / 3.0, c.y, z), 0.0);
  o.st = textureSampleLevel(l_tV, sLin, vec3f((c.x + 2.0) / 3.0, c.y, z), 0.0).rgb;
  let fall = min(1.0, ${f(L0 * 2 ** ((LAYERS - 1) * 0.75))} / max(dz, 1.0));
  o.c = a.rgb * fall * fall * o.w; o.st *= fall * o.w; o.vis = mix(1.0, sat(a.w), o.w) ; o.m = b.xyz;
  o.k = mix(1.0, b.w, o.w); return o;
}

fn l_lobe(m: vec3f, n: vec3f) -> f32 { let r = min(length(m), 0.98); let c = dot(m, n) / max(length(m), 1e-6);
  if (r <= 0.75) {
    let q = 2.0 * r / (1.0 + sqrt(1.0 - 1.3333333 * r * r)); let x = 1.0 + q * c; return x * x / (1.0 + q * q / 3.0);
  }
  let s = sqrt(3.0 * (1.0 - r) / r); let x = clamp(c + s, 0.0, 2.0 * s); return r * (x * x / s + 4.0 * max(c - s, 0.0));
  }
`;
