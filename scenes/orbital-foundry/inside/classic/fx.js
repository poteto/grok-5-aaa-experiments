//
import { sub } from '../lib/api.js';
import { once } from '../lib/preload.js';
const hashStr = (s) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};
const MAXE = 64,
  NSP = 96;
const CODE = /* wgsl */ `
struct E { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(1) @binding(0) var<uniform> EM: array<E, ${MAXE}>;
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32, @location(1) col: vec4f, @location(2) q: vec4f }
fn rnd(a: u32, b: u32) -> f32 { var s = (a * 747796405u + b * 2891336453u + 1u); s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; s ^= s >> 22u; return f32(s >> 8u) / 16777216.0; }
fn corner(i: u32) -> vec2f { var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1)); return c[i]; }
fn tanb(n: vec3f) -> vec3f { return normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9))); }
//                                                                                                       
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var v: V; v.pos = vec4f(9, 9, 0.5, 1);
  let k = ii / ${NSP}u; let j = ii % ${NSP}u; let e = EM[k]; let ty = u32(e.b.w); let q = corner(vi);
  v.id = k;
  if (ty == 2u) { //                    
    if (j > 0u) { return v; }
    let L = e.c.y; let c = e.a.xyz + e.b.xyz * L * 0.5; let R = L * 0.75 + e.c.x * 2.0; let z = dot(c, OF.fwd.xyz);
    if (z < -R) { return v; }
    if (z < R * 1.2) { v.pos = vec4f(q, 0.5, 1); return v; }
    let cc = OF.vp * vec4f(c + (OF.right.xyz * q.x + OF.up.xyz * q.y) * R * 1.3, 1); v.pos = vec4f(cc.xy / cc.w, 0.5, 1); return v;
  }
  var p1 = e.a.xyz; var p0 = p1; var col = vec3f(0); var size = e.c.w;
  if (ty == 1u && j == 0u) { col = vec3f(0.75, 0.85, 1.0) * 12.0 * e.a.w; size = e.c.w * 5.0; }
  else {
    if (f32(j) >= e.d.w) { return v; }
    let sd0 = u32(e.d.y) * 977u + j; let life0 = e.c.z;
    var age: f32; var sd = sd0;
    if (e.d.z > 0.5) { let ph = e.d.x / life0 + rnd(sd0, 9u); age = fract(ph) * life0; sd = sd0 * 31u + u32(floor(ph) + 1000.0); }
    else { age = e.d.x - rnd(sd0, 1u) * 0.05; }
    let life = life0 * (0.4 + 0.6 * rnd(sd, 2u));
    if (age < 0.0 || age > life) { return v; }
    let n = e.b.xyz; let t1 = tanb(n); let t2 = cross(n, t1);
    let ph = rnd(sd, 3u) * 6.283; let ct = 1.0 - rnd(sd, 4u) * min(e.c.y, 1.5); let st = sqrt(max(1.0 - ct * ct, 0.0));
    let vel = (n * ct + (t1 * cos(ph) + t2 * sin(ph)) * st) * e.c.x * (0.4 + 1.0 * rnd(sd, 5u));
    p1 = e.a.xyz + vel * age; p0 = e.a.xyz + vel * max(age - 0.03, 0.0);
    let h = 1.0 - age / life; col = mix(vec3f(1, 0.2, 0.03), vec3f(1, 0.6, 0.25), h) * 3.0 * h * h * e.a.w;
  }
  let c1 = OF.vp * vec4f(p1, 1); let c0 = OF.vp * vec4f(p0, 1);
  if (c1.w < OF.fwd.w || c0.w < OF.fwd.w) { return v; }
  let s1 = c1.xy / c1.w * OF.res.xy * 0.5; let s0 = c0.xy / c0.w * OF.res.xy * 0.5;
  let seg = s1 - s0; let sl = length(seg); let ax = select(vec2f(1, 0), seg / max(sl, 1e-4), sl > 1e-3);
  let wpx = size * OF.misc.x / c1.w; let glow = ty == 1u && j == 0u; let sig = clamp(wpx, select(0.7, 1.5, glow), 60.0);
  col *= clamp(wpx * wpx / (sig * sig), select(0.2, 0.3, glow), 1.0);
  let ext = sig * 3.0; let px = mix(s0, s1, q.x * 0.5 + 0.5) + ax * q.x * ext + vec2f(-ax.y, ax.x) * q.y * ext;
  v.pos = vec4f(px / (OF.res.xy * 0.5), 0.5, 1);
  v.col = vec4f(col, mix(c0.w, c1.w, q.x * 0.5 + 0.5) - max(size * 4.0, 0.2));
  v.q = vec4f(q.x * (sl * 0.5 + ext) / sig, q.y * 3.0, sl * 0.5 / sig, 0);
  return v;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let e = EM[v.id]; let d = g_depth(vec2i(v.pos.xy));
  if (u32(e.b.w) == 2u) {
    let ray = g_ray(v.pos.xy); let sc = length(ray); let rd = ray / sc;
    let o = e.a.xyz; let ax = e.b.xyz; let L = e.c.y; let r = e.c.x;
    let b = dot(rd, ax); let dd = dot(rd, -o); let ee = dot(ax, -o); let den = max(1.0 - b * b, 1e-3);
    let s = clamp((ee - b * dd) / den, 0.0, L); let t = max(s * b - dd, 0.0);
    let miss = length(rd * t - (o + ax * s)); let u = saturate(s / L); //                                                                   
    let wc = r * (0.6 + u); let wf = r * 0.8 + s * 0.4;
    let soft = saturate((d * sc - t) / (wf + 1e-3) + 0.6);
    let c = (vec3f(0.75, 0.85, 1) * exp(-miss * miss / (wc * wc)) * exp(-u * 5.5) * 1.5 + vec3f(0.45, 0.55, 1) * exp(-miss * miss / (wf * wf)) * pow(1.0 - u, 2.2) * r / wf * 0.2);
    return vec4f(c * soft * e.a.w / max(sqrt(den), 0.45), 0);
  }
  if (d < v.col.w) { discard; }
  let dx = max(abs(v.q.x) - v.q.z, 0.0);
  return vec4f(v.col.rgb * exp(-(v.q.y * v.q.y + dx * dx)), 0);
}`;

async function pipeline(device, ctx) {
  const m = await ctx.shader(ctx.wgsl(0) + CODE, 'fx');
  const lay = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }] });
  const one = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const pipe = await device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.layout(), lay] }),
    vertex: { module: m, entryPoint: 'vs' },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: { color: one, alpha: one } }] },
  });
  return { lay, pipe };
}
const shared1 = (device, ctx, hold) => once(device, 'fx' + ctx.wgsl(0), () => pipeline(device, ctx), hold);
export const precompile = (ctx) => shared1(ctx.device, ctx, true);

export async function createFx(device, ctx) {
  const C = ctx.config.fxConfig || {};
  const [{ lay, pipe }, core] = await Promise.all([
    shared1(device, ctx),
    ctx.melts?.length || ctx.welds?.length || ctx.vents?.length ? ctx.classic.createCore(device, ctx) : null,
  ]);
  const data = new Float32Array(MAXE * 16),
    ub = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const g1 = device.createBindGroup({ layout: lay, entries: [{ binding: 0, resource: { buffer: ub } }] });
  const gain = C.gain ?? 1,
    flick = (t, s) => 0.85 + 0.15 * Math.sin(t * 23 + s) * Math.sin(t * 14.3 + s * 2);
  const hits = (ctx.scene.events || []).filter(
    (e) => (e.type || 'impact') === 'impact' && (e.speed ?? 0) > (C.impactSpeed ?? 1.0),
  );
  let gb;
  return {
    resize(w, h, T) {
      gb = ctx.bind(T);
    },
    lights(t, f) {
      const out = core
        ? core
            .lights(f.local)
            .map((l) => ({
              ...l,
              position: l.pos,
              color: l.color.map((c) => (c / 6) * (l.end ? (C.meltGain ?? 1) : 1)),
              kind: l.end ? 'melt' : 'weld',
            }))
        : [];
      ctx.scene.effects(f).forEach((e, i) => {
        if (e.type !== 'weld' || !(e.intensity > 0.01)) return;
        const s = e.scale ?? 1,
          n = e.normal || [0, 1, 0],
          I = 25 * s * s * e.intensity * flick(t, i) * gain;
        out.push({
          id: e.id,
          position: e.position.map((v, k) => v + n[k] * 1.5 * s),
          color: [0.7 * I, 0.8 * I, I],
          radius: s,
          range: 40 * s,
          kind: 'weld',
          priority: 1,
        });
      });
      return out;
    },
    encode(enc, f) {
      if (core) core.encode(enc, ctx.classic.adapt(f));
      const cam = f.camera.position;
      let n = 0;
      const put = (a, b, c, d) => {
        if (n < MAXE) data.set([...sub(a[0], cam), a[1] * gain, ...b, ...c, ...d], n++ * 16);
      };
      for (const e of ctx.scene.effects(f)) {
        const sd = hashStr(String(e.id)) % 4096;
        if (e.type === 'sparks')
          put(
            [e.position, e.intensity],
            [...(e.direction || [0, 1, 0]), 0],
            [e.speed ?? 8, e.spread ?? 0.6, e.life ?? 1.2, (e.size ?? 0.15) * 0.3],
            [e.since || 0, sd, 1, e.count ?? 60],
          );
        else if (e.type === 'weld' && e.intensity > 0.01) {
          const s = e.scale ?? 1;
          put(
            [e.position, e.intensity * flick(f.t, sd)],
            [...(e.normal || [0, 1, 0]), 1],
            [10 * s, 0.9, 0.9, 0.05 * s],
            [f.t, sd, 1, 80],
          );
        } else if (e.type === 'plume' && e.intensity > 0.01) {
          const r = e.radius ?? 0.3;
          put(
            [e.position, e.intensity],
            [...e.direction, 2],
            [r, (e.length ?? r * 14) * (0.5 + 0.5 * e.intensity), 0, 0],
            [f.t, sd, 0, 0],
          );
        }
      }
      for (const h of hits) {
        const age = f.t - h.t;
        if (age < 0 || age > 1.2 || h.t < f.shot.start) continue;
        put(
          [h.position, 1],
          [...(h.normal || [0, 1, 0]), 0],
          [Math.max(2, h.speed * 2), 1.2, 1.1, h.size ?? 0.02],
          [age, Math.floor(h.t * 997) % 4096, 0, 60],
        );
      }
      if (!n) return;
      device.queue.writeBuffer(ub, 0, data, 0, n * 16);
      const p = enc.beginRenderPass({
        colorAttachments: [{ view: f.targets.views.hdr, loadOp: 'load', storeOp: 'store' }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, gb);
      p.setBindGroup(1, g1);
      p.draw(6, n * NSP);
      p.end();
    },
    dispose() {
      ub.destroy();
      core?.dispose();
    },
  };
}
