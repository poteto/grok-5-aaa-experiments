import {
  Geo,
  buildBody,
  buildCephalic,
  buildEyes,
  buildTail,
  buildTailStrip,
  buildDorsal,
  buildPelvic,
  bakeVentralAO,
  CEPH,
} from './mesh.js';
import { followCeph, followState } from './follow.js';
import { followBend, followTrack } from './follow-track.js';
import {
  leadState as swimState,
  mateState,
  leadBend,
  mateBend,
  bodyPose,
  COUNT,
  stateOf,
  bendOf,
  scaleOf,
} from '../wild-chase/wild-chase-flight.js';
import { cephWGSL, cephPose } from './ceph.js';
import { bakeSkin } from './bake.js';
import { startSkin, joinSkin, attachSkin } from './skindetail/index.js';
import { EDGE_WGSL, EDGE_LAYOUT, edgesOn, createEdges } from './edges.js';
import { BEND, bendWings, bendTail, strokeWave } from './bend.js';
import { mantaUStruct, BODY_WGSL, DEFORM_WGSL, U_HEAD, U_SIZE, U_X } from './deform.wgsl.js';
import { TAIL_VIS } from './flesh.js';
import { createBuffer } from '../../engine/gpu.js';
import { trailTail } from './body-form.js';
import { LIGHT_WGSL, LIGHT_COMMON_WGSL, lightU } from './body-light.js';
import { HIDE, TINT, gillTable } from './body-hide.js';
import { basisFromForward } from '../../engine/math.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const VERT_COMMON =
  cephWGSL(CEPH) +
  `
fn mantaDeform(v: VIn) -> Def {
  let part = i32(v.color.x + 0.5);
  if (part == 2) { return deformCeph(v.extra); }
  return deformSurface(v.pos, v.normal);
}
`;

const LIT_WGSL =
  '// BODY_SHARED\n' +
  mantaUStruct(2) +
  DEFORM_WGSL +
  VERT_COMMON +
  LIGHT_WGSL +
  gillTable() +
  `
@group(2) @binding(1) var tC: texture_2d<f32>;
@group(2) @binding(2) var tN: texture_2d<f32>;
@group(2) @binding(3) var tS: sampler;
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) col: vec4f,
  @location(4) @interpolate(perspective, centroid) ext: vec4f,
  @location(5) @interpolate(perspective, centroid) tw: vec3f,
  @location(6) @interpolate(perspective, centroid) bw: vec3f,
  @location(8) vis: vec2f,    //
  @location(9) g0: vec4f,     //
  @location(10) g1: vec4f,
  @location(7) g2: vec4f,
  @location(11) rp: vec3f,   //
  @location(12) rn: vec3f,   //
};
@vertex fn vs(v: VIn) -> VO {
  let part = i32(v.color.x + 0.5);
  var o: VO;
  o.uv = v.uv; o.col = v.color; o.ext = v.extra; o.rp = v.pos; o.rn = v.normal;
  let d = mantaDeform(v);
  let w = (mu.model * vec4f(d.p, 1.0)).xyz;
  o.n = (mu.model * vec4f(d.n, 0.0)).xyz;
  o.tw = (mu.model * vec4f(d.tx, 0.0)).xyz; o.bw = (mu.model * vec4f(d.tz, 0.0)).xyz;
  let gl = giAt(w + normalize(o.n) * 0.05); o.g0 = giPack0(gl); o.g1 = giPack1(gl); o.g2 = giPack2(gl);
  o.vis = vec2f(1.0, 1.0);
  if (part == 0) {
    o.ext.x = abs(v.normal.y);
    o.ext.y = 0.0; o.ext.z = 0.0;
    if (v.extra.y + v.extra.z > 0.0) {
      let tx = normalize(o.tw); let tz = normalize(o.bw);
      o.vis.x = formKeep(gl, normalize(o.n), tx, tz, -normalize(cross(tz, tx)), vec4f(unpackH(v.extra.y), unpackH(v.extra.z)));
    }
  }
  if (part == 2) { o.tw = d.tx; o.bw = d.tz; }
  o.pos = frame.viewProj * vec4f(w, 1.0);
  o.w = w;
  return o;
}

@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var n = normalize(i.n);
  let part = i32(i.col.x + 0.5);
  //
  if (!ff && part != 2) { n = -n; }
  let ng = n;
  let topW = smoothstep(0.05, 0.95, clamp(i.col.z, 0.0, 1.0));
  //
  var st = i.uv;
  if (part == 2) { st = vec2f(0.70 + 0.09 * i.uv.x, 0.38 + 0.10 * i.uv.y); }
  let uv = vec2f(st.x, clamp(st.y, 0.01, 0.99) * 0.5);
  let cD = textureSample(tC, tS, uv); let dD = textureSample(tN, tS, uv);
  let cV = textureSampleBias(tC, tS, uv + vec2f(0.0, 0.5), mu.pad[3].w); let dV = textureSample(tN, tS, uv + vec2f(0.0, 0.5));
  let fpz = fwidth(i.rp.z);
  //
  let sk = mix(mu.pad[3].x, mu.pad[3].y, saturate(cV.a * 2.0 - 1.0));
  let sc = select(sk, mix(1.0, mu.pad[3].x, cV.a * 2.0), cV.a < 0.5);
  let c = mix(cV.rgb * cV.rgb * mix(vec3f(sc), sc * vec3f(0.96, 1.0, 1.08), saturate(cV.a * 2.0)), cD.rgb * cD.rgb, topW); let dd = mix(dV, dD, topW);
  let tw = normalize(i.tw); let bw = normalize(i.bw);
  let PALE = ${TINT} * ${HIDE.belly.toFixed(4)};
  var keep = i.vis.x; var gopen = 0.0;
  var alb = vec3f(0.5); var ao = 1.0;
  var belly = 1.0 - topW; var cav = 0.0;
  var nf = n;   //
  if (part == 0) {
    alb = c; ao = clamp(i.col.y, 0.0, 1.0) * dd.z;
    //
    var sl = (dd.xy - 0.5) * 2.0;
    let under = (1.0 - topW) * smoothstep(0.3, 0.7, -i.rn.y);
    if (under > 0.0) {
      //
      let V = normalize(frame.camPos.xyz - i.w);
      let G = gillAt(i.rp.xz, fpz, dot(V, bw) / max(dot(V, ng), 0.25));
      gopen = G.open * under;
      alb *= mix(vec3f(1.0), vec3f(1.05, 0.98, 1.0) * mu.pad[2].w, gopen);
      ao *= mix(1.0, G.vis, under);
      sl.y -= G.tilt * under * mu.pad[3].z;
    }
    let fl = fleshShade(i.rp, i.rn); ao *= fl.z;
    n = normalize(n - (tw * sl.x + bw * sl.y) * clamp(i.ext.x, 0.0, 1.0) - (tw * fl.x + bw * fl.y));
    //
    let md = clamp(i.col.w, 0.0, 1.0);
    let im = smoothstep(0.35, 0.64, md);
    alb = mix(alb, PALE * vec3f(1.0, 0.97, 0.98) * mu.pad[2].x, im); belly = max(belly, im); cav = im;
    //
    ao = mix(ao, mix(1.0, 0.65, smoothstep(0.5, 1.0, md)), im);
    nf = normalize(mix(n, normalize(bw - 0.5 * normalize(cross(bw, tw)) + 0.25 * n), im));
  } else if (part == 3) {
    alb = vec3f(0.022, 0.022, 0.025); belly = 0.5;
  } else if (part == 2) {
    //
    let k = clamp(i.tw.z, 0.0, 1.0); let low = i.tw.x; let occ = clamp(i.tw.y, 0.0, 1.0);
    let lip = clamp(i.bw.y, 0.0, 1.0); let rt = clamp(i.bw.z, 0.0, 1.0);
    let tex = clamp(cD.r * cD.r / 0.045, 0.75, 1.3);
    let dark = vec3f(0.05, 0.052, 0.057) * tex;
    //
    let cp = smoothstep(-0.3, 0.15, low + mu.pad[4].x - 0.6 * smoothstep(0.25, 1.0, k) + 0.25 * lip + 0.1 * rt + (tex - 1.0) * 0.5);
    alb = mix(dark, PALE * mix(mu.pad[4].y, 1.0, rt), cp);
    ao = 1.0 - 0.45 * occ;
    belly = cp;
  } else if (part == 4) {
    //
    alb = mix(vec3f(0.06, 0.062, 0.068), vec3f(0.12, 0.123, 0.13), smoothstep(0.2, 1.0, i.col.w));
    belly = 0.0;
  } else {
    //
    let topSide = dot(normalize(cross(bw, tw)), frame.camPos.xyz - i.w) > 0.0;
    alb = select(PALE * mix(${HIDE.aft.toFixed(3)}, 0.5, smoothstep(0.5, 1.0, i.uv.y)), vec3f(0.06, 0.062, 0.068), topSide);
    belly = select(1.0, 0.0, topSide);
  }
  ao = mix(1.0, clamp(ao, 0.0, 1.0), mu.pad[1].w);
  keep = mix(keep, 1.0, cav);
  if (mu.body.w > 2.5) { alb = vec3f(0.5); }
  else if (mu.body.w > 1.5) { let L = normalize(vec3f(0.4, 0.8, 0.5)); let d = max(dot(n, L), 0.0) * 0.8 + 0.25 + 0.2 * max(dot(n, -L), 0.0); return vec4f(vec3f(d), 1.0); }
  else if (mu.body.w > 0.5) { return vec4f(alb * 1.2, 1.0); }

  let L = frame.sunDir.xyz;
  let ns = select(n, nf, cav > 0.0);
  var lit = alb * giLive(i.w, ns, giEval(giUnpack3(i.g0, i.g1, i.g2), ns)) * (min(keep, ao) / PI);
  let nl = max(dot(ns, L), 0.0) * smoothstep(-0.08, 0.04, dot(ng, L)) * (1.0 - 0.8 * cav);
  if (nl > 0.0) {
    lit += alb * sunIrradiance(i.w) * causticFactor(i.w, ng).x * (nl * sunShadow(i.w, ng) * mix(1.0, ao, 0.5) * mu.pad[1].z / PI);
  }
  return vec4f(applyMedium(lit, i.w), 1.0);
}
`;

const tailWGSL = (edges) =>
  '// BODY_SHARED\n' +
  mantaUStruct(2) +
  BODY_WGSL +
  LIGHT_COMMON_WGSL +
  (edges ? EDGE_WGSL : '') +
  `
struct TO {
  @builtin(position) pos: vec4f,
  @location(0) col: vec3f,
  @location(1) u: vec3f,   //
};
@vertex fn vsTail(v: VIn) -> TO {
  var o: TO;
  if (v.extra.w > 0.5) { o.pos = vec4f(v.pos.xy, 1.0, 1.0); o.u = vec3f(0.0, 0.0, -1.0); return o; }
  let t = v.extra.x;
  let w = (mu.model * vec4f(tailPos(v.pos, t), 1.0)).xyz;
  let dt = select(0.03, -0.03, t > 0.9);
  let w2 = (mu.model * vec4f(tailPos(v.pos - vec3f(0.0, 0.0, dt * ${BEND.tailL}), t + dt), 1.0)).xyz;
  let ax = normalize((w2 - w) * sign(dt));
  let V = normalize(frame.camPos.xyz - w);
  let up = normalize((mu.model * vec4f(bodyRot(vec3f(0.0, 1.0, 0.0)), 0.0)).xyz);
  let lf = normalize(cross(up, -ax));
  var sd = cross(ax, V);
  if (dot(sd, sd) < 1e-6) { sd = lf; }
  sd = normalize(sd);
  let r = length(vec2f(dot(sd, lf) * v.extra.y, dot(sd, up) * v.extra.z)) * length(mu.model[0].xyz);
  let px = max(dot(w - frame.camPos.xyz, frame.camFwd.xyz), 0.05) * 2.0 / (frame.resolution.y * frame.proj[1][1]);
  let hw = r / px;
  let ext = hw + 1.0;
  var n = normalize(cross(sd, ax));
  if (dot(n, V) < 0.0) { n = -n; }
  let top = smoothstep(-0.8, 0.1, dot(n, up));
  let alb = mix(vec3f(0.22), vec3f(0.05, 0.05, 0.055), top);
  let sun = sunIrradiance(w);
  let lit = alb * (giLight(w, n, n) + sun * max(dot(n, frame.sunDir.xyz), 0.0) * mu.pad[1].z) / PI;
  o.col = applyMediumForward(lit, w);
  o.u = vec3f(ext * v.uv.y, hw, 1.0 - smoothstep(${(TAIL_VIS * 0.78).toFixed(4)}, ${TAIL_VIS.toFixed(4)}, t));
  o.pos = frame.viewProj * vec4f(w + sd * ext * px * v.uv.y + V * r, 1.0);
  return o;
}
@fragment fn fsTail(i: TO) -> @location(0) vec4f {
${edges ? '  if (i.u.z < 0.0) { return edgeColor(i.pos); }' : ''}
  //
  let a = clamp(min(i.u.x + 0.5, i.u.y) - max(i.u.x - 0.5, -i.u.y), 0.0, 1.0) * i.u.z;
  return vec4f(i.col * a, a);
}
`;

function buildGeometry() {
  const t0 = performance.now();
  const g = new Geo();
  const body = buildBody(g);
  buildCephalic(g, 1);
  buildCephalic(g, -1);
  buildEyes(g);
  buildDorsal(g);
  buildPelvic(g);
  const nBody = g.i.length;
  buildTailStrip(g);
  const nLit = g.i.length;
  buildTail(g);
  g.normals();
  bakeVentralAO(g, body.rows);
  const nShadow = g.i.length;
  for (const [x, y] of [
    [-1, -1],
    [3, -1],
    [-1, 3],
  ])
    g.i.push(g.vert([x, y, 0], [0, 0], [0, 0, 0, 0], [0, 0, 0, 1]));
  return {
    v: new Float32Array(g.v),
    i: new Uint32Array(g.i),
    n: g.n,
    nBody,
    nLit,
    nShadow,
    ms: performance.now() - t0,
  };
}

function skins(device) {
  const skin = bakeSkin(device);
  return { skin, mateSkin: skin.also('./markings-follow.bin') };
}

function publish(shared) {
  if (shared) shared.physicsBodies = [...(shared.physicsBodies || []).filter((b) => b !== followTrack), followTrack];
}
export function install({ shared }) {
  publish(shared);
}
export function preload({ device }) {
  return Promise.resolve(skins(device));
}

export function prepare({ engine, device, preloaded }) {
  const F = GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: F, texture: {} },
      { binding: 2, visibility: F, texture: {} },
      { binding: 3, visibility: F, sampler: {} },
    ],
  });
  const sbgl = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
  });
  const pipe = engine.createPipeline({ label: 'manta', wgsl: LIT_WGSL, bindGroupLayouts: [bgl], cullMode: 'none' });
  const spipe = engine.createShadowPipeline({
    label: 'mantaShadow',
    bindGroupLayouts: [sbgl],
    wgsl:
      mantaUStruct(1) +
      DEFORM_WGSL +
      VERT_COMMON +
      `
@vertex fn vsShadow(v: VIn) -> @builtin(position) vec4f {
  var p: vec3f;
  if (v.color.x > 5.5) { p = tailPos(v.pos, v.color.w); } else { p = mantaDeform(v).p; }
  return shadowView.viewProj * (mu.model * vec4f(p, 1.0));
}`,
  });
  const edges = edgesOn(engine);
  const tbgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | (edges ? F : 0), buffer: { type: 'uniform' } },
      ...(edges ? EDGE_LAYOUT() : []),
    ],
  });
  const tpipe = engine.createPipeline({
    label: 'mantaTail',
    wgsl: tailWGSL(edges),
    vertex: 'vsTail',
    fragment: 'fsTail',
    bindGroupLayouts: [tbgl],
    cullMode: 'none',
    transparent: true,
    depthWrite: false,
  });
  return {
    skinX: startSkin(engine, device, LIT_WGSL),
    bgl,
    sbgl,
    tbgl,
    pipe,
    spipe,
    tpipe,
    ...(preloaded?.skin ? preloaded : skins(device)),
  };
}

export default async function create(ctx) {
  const c = ctx.prepared ? ctx : { ...ctx, prepared: prepare(ctx) };
  return attachSkin(await createBodies(c), c.prepared.skinX);
}
async function createBodies(ctx) {
  publish(ctx.shared);
  const prepared = ctx.prepared || prepare(ctx);
  const geo = buildGeometry();
  geo.vb = createBuffer(ctx.device, geo.v, GPUBufferUsage.VERTEX, 'manta.vb');
  geo.ib = createBuffer(ctx.device, geo.i, GPUBufferUsage.INDEX, 'manta.ib');
  const c = { ...ctx, prepared };
  const all = await Promise.all(Array.from({ length: COUNT }, (_, k) => make(c, geo, k > 0, k)));
  const [lead, mate] = all,
    bodies = all.map((m) => m.lightBody);
  const both =
    (k) =>
    (...a) => {
      for (const m of all) m[k](...a);
    };
  return {
    ...lead,
    follower: mate,
    lightBodies: () => bodies,
    ...Object.fromEntries(
      ['preUpdate', 'drawShadow', 'drawOpaque', 'composite', 'drawTransparent'].map((k) => [k, both(k)]),
    ),
  };
}

async function make(ctx, geo, mate, nth = mate ? 1 : 0) {
  const { device, layout } = ctx;
  const { bgl, sbgl, tbgl, pipe, spipe, tpipe } = ctx.prepared;
  const skin = nth % 2 ? ctx.prepared.mateSkin : ctx.prepared.skin;
  const stateAt = nth > 1 ? (t) => stateOf(nth, t) : mate ? mateState : swimState,
    bend = nth > 1 ? bendOf(nth) : mate ? mateBend() : leadBend();
  const { nBody, nLit, nShadow, vb, ib } = geo;
  const scale = nth > 0 ? scaleOf(nth) : (layout.MANTA_DISC_WIDTH || 3.6) / 3.6;
  const ubuf = device.createBuffer({ size: U_SIZE * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const samp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const sbg = device.createBindGroup({ layout: sbgl, entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: ubuf } },
      { binding: 1, resource: skin.color.createView() },
      { binding: 2, resource: skin.detail.createView() },
      { binding: 3, resource: samp },
    ],
  });
  await skin.ready;
  const sx = joinSkin(ctx.prepared.skinX, ubuf, samp, skin);
  const U = new Float32Array(U_SIZE * 4);
  const edges = createEdges(ctx.engine, device, tbgl, ubuf, U, nShadow);
  const state = {};
  const lightBody = { p: [0, 0, 0], up: [0, 1, 0], r: 1.98 * scale, pose: U, wing0: U_HEAD * 4 };
  const TAU = Math.PI * 2;
  function update(t) {
    const S = stateAt(t),
      tc = bend.sim ? t : S.u * layout.DURATION;
    const dbg = globalThis.__mantaDbg || {};
    if (dbg.still) {
      S.position = [0, -8, 0];
      S.forward = [0, 0, 1];
      S.turnRate = S.turn = dbg.turn || 0;
      S.pastCurve = S.turnRate;
      S.glide = dbg.glide || 0;
      S.bank = dbg.bank || 0;
      if (!dbg.live) {
        S.cephL = S.cephR = [0, 0, 0, 0];
      }
    }
    if (dbg.ceph) {
      S.cephL = dbg.ceph;
      S.cephR = dbg.ceph2 || dbg.ceph;
    }
    const f = S.forward;
    const bank = dbg.bank ?? S.bank;
    let lx = f[2],
      lz = -f[0];
    const ll = Math.hypot(lx, lz) || 1;
    lx /= ll;
    lz /= ll;
    const ux = f[1] * lz,
      uy = f[2] * lx - f[0] * lz,
      uz = -f[1] * lx;
    const cb = Math.cos(bank),
      sb = Math.sin(bank);
    const U2 = [ux * cb - lx * sb, uy * cb, uz * cb - lz * sb];
    U.set(basisFromForward(S.position, f, U2, scale), 0);
    const ul = Math.hypot(U[4], U[5], U[6]) || 1;
    lightBody.p = [U[12], U[13], U[14]];
    lightBody.up = [U[4] / ul, U[5] / ul, U[6] / ul];
    const q = dbg.phase ?? S.phase;
    const g = dbg.hold ?? 0;
    const glide = dbg.glide ?? S.glide;
    const flapW = 1 - glide;
    const cs = TAU * (q - 0.1);
    const pitchUp = Math.sin(cs) * 0.055 * flapW;
    const heave = -0.04 * strokeWave(q - 0.1, g) * flapW;
    U.set([heave, -pitchUp, -S.turn * 0.03, dbg.mode ?? (dbg.clay ? 2 : dbg.albedo ? 1 : 0)], 16);
    bodyPose(U, S);
    const nod = 0.12 * Math.sin(cs - 1.0) * flapW;
    for (const [sd, off, ov] of [
      [1, 20, dbg.ceph],
      [-1, 24, dbg.ceph2 || dbg.ceph],
    ]) {
      const cp = bend.sim ? bend.fins(t, sd) : mate ? followCeph(t, sd) : cephPose(t, sd);
      if (!bend.sim) cp[0] += nod * 0.12;
      U.set(ov ? [ov[0], ov[1], ov[2], cp[3]] : cp, off);
    }
    bend.bendWings(U, U_HEAD * 4, {
      t: tc,
      phase: q,
      hold: g,
      glide,
      glideV: dbg.gv ?? 0.56,
      turn: clamp(S.turn / 0.3, -1, 1),
      loopA: TAU * S.u,
    });
    bend.bendTail(U, (U_HEAD + 4 * BEND.n) * 4, {
      t: tc,
      phase: q,
      flapW,
      turn: -clamp(S.pastCurve, -0.3, 0.3),
      loopA: TAU * S.u,
      pitch: bend.sim ? -U[17] : pitchUp,
    });
    trailTail(U, (U_HEAD + 4 * BEND.n) * 4, BEND.tailN, BEND.tailL, q, flapW, TAU * S.u, pitchUp, mate ? 2.1 : 0.4);
    bend.extra?.(U, U_X * 4, t);
    U[28] = mate ? 1 : 0;
    U.set(lightU(dbg), 32);
    device.queue.writeBuffer(ubuf, 0, U);
    state.S = S;
    state.bank = bank;
    return S;
  }
  const self = {
    name: 'manta',
    lightBody,
    setTime: update,
    swimState: stateAt,
    frameAt(t) {
      update(t);
      const m = U.subarray(0, 16);
      return { p: [m[12], m[13], m[14]], left: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], fwd: [m[8], m[9], m[10]] };
    },
    stats: { vertices: geo.n, triangles: nLit / 3, buildMs: geo.ms },
    preUpdate(st) {
      update(st.time);
      if (ctx.shared && nth < 2) ctx.shared[mate ? 'followerPose' : 'mantaPose'] = state.S;
    },
    drawShadow(pass) {
      pass.setPipeline(spipe);
      pass.setBindGroup(1, sbg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(nBody);
      pass.drawIndexed(nShadow - nLit, 1, nLit);
    },
    drawOpaque(pass) {
      const fx = sx.active && sx.active();
      pass.setPipeline(fx ? sx.pipe : pipe);
      pass.setBindGroup(2, fx ? sx.bg : bg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(nBody);
    },
    composite(enc, io) {
      edges.composite(enc, io);
    },
    drawTransparent(pass) {
      pass.setPipeline(tpipe);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      edges.draw(pass);
      pass.drawIndexed(nLit - nBody, 1, nBody);
    },
  };
  update(0);
  return self;
}
