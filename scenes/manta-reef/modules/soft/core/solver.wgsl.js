import { RIPPLE_WGSL } from './ripple.wgsl.js';
export const SOLVER_WGSL =
  RIPPLE_WGSL +
  `
struct SolverU {
  time: vec4f,      //
  counts: vec4u,    //
  rep: array<vec4f, 16>,  //
  level: vec4u,     //
};
@group(0) @binding(0) var<uniform> su: SolverU;
@group(0) @binding(1) var<storage, read> nodesIn: array<vec4f>;
@group(0) @binding(2) var<storage, read> groups: array<vec2u>;
@group(0) @binding(3) var<storage, read> table: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> nodesOut: array<vec4f>;
@group(0) @binding(5) var<storage, read> groupVis: array<u32>;
@group(0) @binding(6) var<storage, read> levelNodes: array<vec4u>; //

const TAU_S: f32 = 6.28318530718;

fn qmul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
fn qrot(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn qaxis(ax: vec3f, an: f32) -> vec4f { return vec4f(ax * sin(an * 0.5), cos(an * 0.5)); }
fn qfromto(a: vec3f, b: vec3f) -> vec4f {
  let d = dot(a, b);
  if (d < -0.9999) {
    var c = vec3f(1.0, 0.0, 0.0);
    if (abs(a.x) > 0.9) { c = vec3f(0.0, 1.0, 0.0); }
    return vec4f(normalize(cross(a, c)), 0.0);
  }
  return normalize(vec4f(cross(a, b), 1.0 + d));
}
fn sstep(x: f32) -> f32 { let t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

//
fn bendAt(probe: u32, cls: u32, s: f32, ph: f32) -> vec3f {
  let nT = u32(su.time.w);
  let nSeg = su.counts.z;
  let base = ((probe * su.counts.y + cls) * nT) * nSeg;
  let ft = fract(ph) * f32(nT);
  let t0 = u32(floor(ft)) % nT; let t1 = (t0 + 1u) % nT; let tf = ft - floor(ft);
  let fs = clamp(s, 0.0, 1.0) * f32(nSeg - 1u);
  let s0 = min(u32(floor(fs)), nSeg - 1u); let s1 = min(s0 + 1u, nSeg - 1u); let sf = fs - f32(s0);
  let a = mix(table[base + t0 * nSeg + s0].xyz, table[base + t0 * nSeg + s1].xyz, sf);
  let b = mix(table[base + t1 * nSeg + s0].xyz, table[base + t1 * nSeg + s1].xyz, sf);
  return mix(a, b, tf);
}

//
//
fn xeniaPulse(ph: f32) -> f32 {
  let f = fract(ph);
  let up = 0.27;
  if (f < up) { let x = f / up; return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }
  let x = (f - up) / (1.0 - up);
  return 1.0 - sstep(x);
}

//
fn rarePulse(ph: f32) -> f32 {
  let f = fract(ph);
  if (f < 0.02) { return sstep(f / 0.02); }
  if (f < 0.035) { return 1.0; }
  if (f < 0.09) { return 1.0 - sstep((f - 0.035) / 0.055); }
  return 0.0;
}

fn solveNode(i: u32) {
  let dur = su.time.z;
  let lt = su.time.y;
  {
    let o = i * 8u;
    let n0 = nodesIn[o]; let n2 = nodesIn[o + 2u]; let n3 = nodesIn[o + 3u];
    let n4 = nodesIn[o + 4u]; let n5 = nodesIn[o + 5u]; let n6 = nodesIn[o + 6u]; let n7 = nodesIn[o + 7u];
    let parent = i32(n0.w);
    var skin = vec4f(0.0, 0.0, 0.0, 1.0);
    var pos = n0.xyz;
    if (parent >= 0) {
      let po = u32(parent) * 2u;
      let ppos = nodesOut[po].xyz;
      skin = nodesOut[po + 1u];
      let seg = n0.xyz - nodesIn[u32(parent) * 8u].xyz;
      let segLen = length(seg);
      pos = ppos;
      if (segLen > 1e-7) {
        var T = qrot(skin, seg / segLen);
        let ds = n6.z;
        var w = vec3f(0.0);
        if (ds > 0.0 && n2.z != 0.0) {
          let ph = lt - n3.x / dur;
          let b1 = bendAt(u32(n2.y), u32(n2.x), n2.w, ph);
          let b0 = bendAt(u32(n2.y), u32(n2.x), n2.w - ds, ph);
          w = cross(T, b1 - b0) * n2.z;
        }
        //
        if (n6.w > 2.5) {
          //
          let d = n4.xz; let d2 = vec2f(d.x * 0.75 - d.y * 0.66, d.y * 0.75 + d.x * 0.66);
          let ph = ripplePhase(n0.xz, d, lt) - vec2f(n3.w);
          let r = (d * sin(ph.x) * n3.y + d2 * sin(ph.y) * n4.w) * rippleGust(n0.xz, lt);
          //
          w += cross(T, vec3f(r.x, cos(ph.x) * n3.y * 0.45, r.y));
        } else if (n3.y != 0.0 || n4.w != 0.0) {
          let autoAx = qrot(skin, n4.xyz);
          var curl = n3.y * sin(TAU_S * lt * n3.z + n3.w);
          if (n4.w != 0.0) {
            if (n6.w > 1.5) { curl += n4.w * rarePulse(lt * n5.x + n5.y); }
            else if (n6.w > 0.5) { curl += n4.w * xeniaPulse(lt * n5.x + n5.y); }
            else { curl += n4.w * (0.5 + 0.5 * sin(TAU_S * lt * n5.x + n5.y)); }
          }
          w += autoAx * curl;
        }
        let ang = length(w);
        if (ang > 1e-7) {
          let q = qaxis(w / ang, min(ang, 1.5));
          skin = qmul(q, skin);
          T = qrot(q, T);
        }
        pos = ppos + T * segLen;
        //
        if (n7.x > 0.0) {
          for (var r = 0u; r < 8u; r++) {
            let ra = su.rep[r * 2u]; let rb = su.rep[r * 2u + 1u];
            if (ra.w <= 0.0) { continue; }
            let ab = rb.xyz - ra.xyz;
            let h = clamp(dot(pos - ra.xyz, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0);
            let c = ra.xyz + ab * h;
            let dv = pos - c;
            let dl = length(dv);
            let rr = ra.w * n7.x + n5.z;
            let reach = rr * 1.6;
            if (dl < reach) {
              let dir = normalize(vec3f(dv.x, min(dv.y, 0.0) - 0.5 * rr, dv.z) + vec3f(1e-5, 0.0, 0.0));
              //
              let want = rr + (reach - rr) * (dl / reach) * (dl / reach);
              let np = pos + dir * (want - dl) * rb.w;
              let nT2 = normalize(np - ppos);
              skin = qmul(qfromto(T, nT2), skin);
              T = nT2;
              pos = ppos + T * segLen;
            }
          }
        }
      }
    }
    nodesOut[i * 2u] = vec4f(pos, 1.0);
    nodesOut[i * 2u + 1u] = normalize(skin);
  }
}

//
//
@compute @workgroup_size(64)
fn solveLevel(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= su.level.y) { return; }
  let e = levelNodes[su.level.x + gid.x];
  if (groupVis[e.y] == 0u) { return; }
  solveNode(e.x);
  for (var k = 1u; k < e.w; k++) {
    let j = e.z + k - 1u;
    solveNode(levelNodes[j >> 2u][j & 3u]);
  }
}
`;
