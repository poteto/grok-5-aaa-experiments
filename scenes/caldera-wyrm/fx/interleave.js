export const INTERLEAVE = { full: 3, keep: 0.1, edge: 0.5, maxStep: 0.05 };

const fl = (x) => (+x).toFixed(4);
const HEAD = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {';
const BIND = '@in tex fx_c; @in tex fx_z; @in tex fx_prev; @out tex fx_o: rgba16float;';
const HW = 'let hw = mix(0.88, 0.78, nearM) * (1.0 - 0.5 * edge);';

const PATTERN = /* wgsl */ `
fn fx_ilOn() -> bool { return fx_u0.b.z >= 0.0; }
fn fx_ilPh() -> i32 { return i32(fx_u0.b.z + 0.5); }
fn fx_ilDue(p: vec2i) -> bool { return (((p.x >> 2u) + p.y) & 1) == fx_ilPh(); }
fn fx_ilPix(g: vec2i) -> vec2i { return vec2i((g.x >> 2u) * 8 + ((g.y + fx_ilPh()) & 1) * 4 + (g.x & 3), g.y); }
`;

const TAPS = [
  [
    [1, 0],
    [0, 1],
  ],
  [
    [2, 0],
    [0, -1],
  ],
  [
    [0, 2],
    [1, -1],
  ],
  [
    [1, -2],
    [1, 1],
  ],
  [
    ['-1 - u', 1],
    ['-1 - u', 0],
  ],
  [
    ['-1 - u', -1],
    ['-2 - u', 0],
  ],
];

export function interleave(march, temp, opt = {}) {
  const C = { ...INTERLEAVE, ...opt };
  if (!march.includes(HEAD) || !temp.includes(HW) || !temp.includes(BIND) || !temp.includes(HEAD)) return null;
  const m = march.replace(
    HEAD,
    PATTERN +
      `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  var id = gid; if fx_ilOn() { id = vec3u(vec2u(fx_ilPix(vec2i(gid.xy))), 0u); }`,
  );
  const list = TAPS.map(
    ([d, f]) =>
      `{ let o = select(vec2i(${f[0]}, ${f[1]}), vec2i(${d[0]}, ${d[1]}), due); fx_ilTap(&A, ip + vec2i(o.x * sg, o.y), 1.0 / (1.0 + f32(o.x * o.x + o.y * o.y)), D, z.y, iz); }`,
  ).join('\n  ');
  const t =
    PATTERN +
    /* wgsl */ `
@in tex fx_c; @in tex fx_z; @in tex fx_prev; @in texD fx_depth; @out tex fx_o: rgba16float; @out tex fx_zo: rgba16float;
struct fx_Il { lo: vec4f, hi: vec4f, sum: vec4f, ws: f32, zs: f32, edge: f32, best: f32, bc: vec4f, bz: f32 };
fn fx_ilZ(ip: vec2i, D: vec2i) -> f32 {
  let fp0 = F.res.xy / vec2f(D); let b0 = vec2i(vec2f(ip) * fp0); let mx = vec2i(F.res.xy) - 1;
  let o1 = max(vec2i(fp0) - 1, vec2i(0));
  let zA = textureLoad(fx_depth, min(b0, mx), 0); let zB = textureLoad(fx_depth, min(b0 + o1, mx), 0);
  let zC = textureLoad(fx_depth, min(b0 + vec2i(o1.x, 0), mx), 0);
  let zD = textureLoad(fx_depth, min(b0 + vec2i(0, o1.y), mx), 0);
  let zd = select(min(min(zA, zB), min(zC, zD)), max(max(zA, zB), max(zC, zD)), ((ip.x + ip.y) & 1) == 1);
  return min(select(linZ(zd), 60000.0, zd <= 0.0), 60000.0) / 1000.0;
}
fn fx_ilTap(A: ptr<function, fx_Il>, q0: vec2i, sp: f32, D: vec2i, z: f32, iz: f32) {

  let q = clamp(q0 + select(vec2i(0), vec2i(8, 2), q0 < vec2i(0)) - select(vec2i(0), vec2i(8, 2), q0 >= D), vec2i(0), D - 1);
  let s = textureLoad(fx_c, q, 0); let zq = textureLoad(fx_z, q, 0).xy;
  let dz = abs(zq.y - z) * iz; let w = exp(-dz) * sp;
  (*A).sum += s * w; (*A).zs += zq.x * w; (*A).ws += w;
  if dz < (*A).best { (*A).best = dz; (*A).bc = s; (*A).bz = zq.x; }
  if dz < 3.0 || min(zq.y, z) > 0.2 { (*A).lo = min((*A).lo, s); (*A).hi = max((*A).hi, s); } else { (*A).edge = 1.0; }
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = vec2i(textureDimensions(fx_c)); let ip = vec2i(id.xy); if any(ip >= D) { return; }
  if !fx_ilOn() { textureStore(fx_zo, ip, textureLoad(fx_z, ip, 0)); fx_ilFull(id); return; }
  let uv = (vec2f(ip) + 0.5) / vec2f(D);
  let due = fx_ilDue(ip);
  let r = ip.x & 3; let sg = select(1, -1, r > 1); let u = min(r, 3 - r);
  var c = vec4f(0); var z = vec4f(0);
  var A = fx_Il(vec4f(1e9), vec4f(-1e9), vec4f(0), 0.0, 0.0, 0.0, 1e9, vec4f(0, 0, 0, 1), 0.0);
  if due {
    c = textureLoad(fx_c, ip, 0); z = textureLoad(fx_z, ip, 0); A.lo = c; A.hi = c; A.sum = c; A.ws = 1.0;
  } else { z.y = fx_ilZ(ip, D); }
  A.bz = z.y;
  let iz = 1.0 / (0.05 * z.y + 0.001);
  ${list}
  var lo = A.lo; var hi = A.hi; let edge = A.edge;
  if lo.x > hi.x { lo = A.bc; hi = A.bc; }
  var mean = A.bc;
  if A.ws > 1e-3 { mean = A.sum / A.ws; if !due { z.x = A.zs / A.ws; } } else if !due { z.x = A.bz; }
  if !due { c = mean; }
  let nearM = 1.0 - smoothstep(0.08, 0.2, z.x);
  let n = fx_u0.b.x;
  var o = c; if due { o = mix(c, mean, 0.6 * exp(-n / 3.0)); }
  let pc = F.pvp * vec4f(viewRay(uv) * z.x * 1000.0, 1.0); let pu = pc.xy / pc.w * vec2f(0.5, -0.5) + 0.5;
  if pc.w > 0.0 && all(pu > vec2f(0)) && all(pu < vec2f(1)) {
    var hv = textureSampleLevel(fx_prev, sLin, pu, 0.0);
    if edge > 0.5 {
      hv = textureLoad(fx_prev, clamp(vec2i(pu * vec2f(D)), vec2i(0), D - 1), 0);
    }
    if due {
      let hw = min(mix(0.88, 0.78, nearM) * (1.0 - 0.5 * edge), n / (n + 1.0) + 0.3);
      o = mix(o, clamp(hv, lo, hi), hw * hw);
    }
    else { o = mix(clamp(hv, lo, hi), mean, max(${fl(C.keep)}, ${fl(C.edge)} * edge)); }
  }
  textureStore(fx_o, ip, o); textureStore(fx_zo, ip, z);
}
` +
    temp.replace(BIND, '').replace(HEAD, 'fn fx_ilFull(id: vec3u) {');
  let k = 0;
  return {
    march: m,
    temp: t,
    frame(ua, seq, valid, dt = 0) {
      const on = !!valid && seq >= C.full && dt <= C.maxStep;
      k = on ? k + 1 : 0;
      ua[6] = on ? k & 1 : -1;
      return on;
    },
    size(w, h) {
      return [Math.ceil(w / 8) * 4, h];
    },
  };
}
