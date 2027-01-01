import { UNIFORM, proxy } from './trace.js';

export const SPILL = [28, 14, 34];
const NX = 8,
  NY = 4,
  NP = NX * NY;

const HEAD = UNIFORM + `@group(0) @binding(0) var<uniform> R: RFU;\n` + proxy(0, 1);

export const land = () =>
  HEAD +
  /* wgsl */ `
@group(0) @binding(5) var<storage, read_write> pts: array<vec4f>;
@compute @workgroup_size(${NP}, 1, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let s = R.sun.xyz; let k = i32(R.sun.w);
  let c = R.win[k * 3]; let rt = R.win[k * 3 + 1]; let wn = R.win[k * 3 + 2].xyz;
  let g = (vec2f(f32(i % ${NX}u), f32(i / ${NX}u)) + 0.5) / vec2f(${NX}.0, ${NY}.0) * 2.0 - 1.0;
  let into = max(-dot(s, wn), 0.05);
  let o = c.xyz + rt.xyz * (g.x * c.w) + vec3f(0.0, g.y * rt.w, 0.0) - s * (0.2 / into);
  let rel = o - c.xyz;
  let clear = abs(dot(rel, rt.xyz)) < c.w + 0.02 && abs(rel.y) < rt.w + 0.02;
  let h = rfTrace(o, -s, 0.05, 24, 0.0);
  let sh = rfShell(o, -s);
  let p = o - s * h.w;
  var area = select(0.0, 4.0 * c.w * rt.w / ${NP}.0 * into, clear);
  var at = vec3f(p.x, 0.04, p.z); var n = vec3f(0.0, 1.0, 0.0);
  if (p.y >= 0.05) {
    if (h.w >= distance(o, sh.xyz) - 0.01) {
      let f = i32(sh.w);
      n = select(select(vec3f(0.0, 0.0, select(-1.0, 1.0, f == 2)), vec3f(select(-1.0, 1.0, f == 4), 0.0, 0.0), f >= 4), vec3f(0.0, -1.0, 0.0), f == 1);
      area *= rfCard(sh, 0.1).a;
    } else {
      var bestD = 1e9;
      for (var b = 0u; b < arrayLength(&rfBox); b++) {
        let H = rfBox[b].h.xyz; let q = rfLoc(b, p - rfBox[b].c.xyz);
        let e = H - abs(q); let out_ = max(max(-e.x, -e.y), -e.z);
        if (out_ > 0.06 || abs(out_) > bestD) { continue; }
        bestD = abs(out_);
        let l = rfLoc(b, s); let w = abs(l) * exp(-max(e, vec3f(0.0)) / 0.12);
        var m = vec3f(0.0, 0.0, sign(l.z));
        if (w.y >= w.x && w.y >= w.z) { m = vec3f(0.0, 1.0, 0.0); } else if (w.x >= w.z) { m = vec3f(sign(l.x), 0.0, 0.0); }
        let cs = rfBox[b].c.w; let sn = rfBox[b].h.w;
        n = vec3f(cs * m.x - sn * m.z, m.y, sn * m.x + cs * m.z);
      }
    }
    at = p + n * 0.12;
  }
  pts[i * 2u] = vec4f(at, area);
  pts[i * 2u + 1u] = vec4f(n, 0.0);
}
`;

export const gather = () =>
  HEAD +
  /* wgsl */ `
@group(0) @binding(5) var outV: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<storage, read> pts: array<vec4f>;
@compute @workgroup_size(4, 2, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let G = vec3u(${SPILL.join('u, ')}u);
  if (any(id >= G)) { return; }
  let p = vec3f(-3.65, 0.0, -4.46) + (vec3f(id) + 0.5) / vec3f(G) * vec3f(7.3, 3.4, 8.92);
  let reach = 6.0;
  var acc = vec4f(0.0);
  for (var i = 0u; i < ${NP}u; i++) {
    let a = pts[i * 2u]; if (a.w <= 0.0) { continue; }
    let d = p - a.xyz; let d2 = dot(d, d); let l = sqrt(d2); let u = d / max(l, 1e-3);
    let cs = dot(u, pts[i * 2u + 1u].xyz); if (cs <= 0.0) { continue; }
    let e = a.w * cs / (3.14159 * (d2 + 0.12)) * exp(-d2 / reach);
    if (e < 2e-4) { continue; }
    if (rfTrace(a.xyz, u, 0.2, 8, 0.0).w < l - 0.25) { continue; }
    acc += vec4f(-u * e, e);
  }
  textureStore(outV, vec3i(id), acc);
}
`;
export const POINTS = NP * 2;
