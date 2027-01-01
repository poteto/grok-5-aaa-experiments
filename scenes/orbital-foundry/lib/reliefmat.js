//
//
import * as A from './api.js';
import { RESOLVE } from './shade.js';
import { SHARED_STRUCTS, GPACK } from './gbuf.js';
import { voxelize } from './grains.js';
import { createIface, RELIEF_IFACE } from './matwrap.js';

const MAXC = 24;
const LINKS = (globalThis[Symbol.for('of.materialLinks')] ||= new WeakMap()); //

//
//
const CK = { heat: 0, deposit: 1, soot: 2, slag: 3 };
const PROFILE = {
  melt: [1.0, 0.3, 0.7, 0.5],
  weld: [1.2, 0.0, 1.1, 0.4],
  sparks: [0.6, 0.1, 0.7, 0.5],
  vent: [0, 1, 0, 0],
  plume: [0.4, 0.8, 0.5, 0],
  heat: [0.8, 0, 0.3, 0],
};
const isV = (v) => v && v.length >= 3 && Number.isFinite(+v[0]) && Number.isFinite(+v[1]) && Number.isFinite(+v[2]);
function kindOf(e, dflt) {
  for (const t of [e.type, e.kind]) if (PROFILE[t]) return t;
  if (e.kind === 'fill' || e.kind === 'lamp') return null;
  const id = String(e.id || e.name || '').toLowerCase();
  return /weld/.test(id)
    ? 'weld'
    : /melt|pour|slag|spatter|furnace/.test(id)
      ? 'melt'
      : /vent/.test(id)
        ? 'vent'
        : /plume|thrust|exhaust/.test(id)
          ? 'plume'
          : dflt;
}

export function sceneCauses({ plan = {}, assembly = {}, world, film, derived = true, gain = 1 }) {
  const out = [],
    S = world?.S,
    nodes = world?.W;
  const add = (a, b, radius, k, face = 0, prio = 0) => {
    if (isV(a) && radius > 0)
      out.push({ a: [...a].slice(0, 3), b: [...(isV(b) ? b : a)].slice(0, 3), radius, k, face, prio });
  };
  for (const c of assembly.causes || []) {
    const ki = CK[c.kind];
    if (ki === undefined) continue;
    const k = [0, 0, 0, 0];
    k[ki] = c.strength ?? 1;
    add(c.a || c.position || c.center, c.b, c.radius, k, c.omni ?? 0.5, 2);
  }
  if (!derived) return out.slice(0, MAXC);
  const seen = new Set();
  const source = (e, dflt) => {
    if (!e) return;
    const kind = kindOf(e, dflt || null);
    if (!kind) return;
    let a = e.a || e.position || e.pos || e.center,
      b = e.b || e.end;
    if (e.seam?.length > 1) {
      a = e.seam[0];
      b = e.seam[e.seam.length - 1];
    }
    if (!isV(a)) return;
    const sz = e.size || 0;
    let R;
    if (e.range) R = A.clamp(e.range * (kind === 'weld' ? 0.5 : 0.6), 4, 160);
    else if (kind === 'melt') R = A.clamp((e.radius || 4) * 8, 8, 160);
    else if (kind === 'weld') R = A.clamp((e.scale || 1.5) * 8, 4, 60);
    else if (kind === 'sparks') R = A.clamp((e.speed || 8) * (e.life || 1) * 0.6 + sz * 10, 3, 30);
    else R = A.clamp((e.radius || e.scale || 2) * 8, 4, 80);
    if (!b && (kind === 'vent' || kind === 'plume')) {
      const d = e.direction || e.dir;
      if (isV(d)) b = A.madd(a, A.norm(d), R * 0.6);
    }
    const s = gain * (e.range ? 0.7 : 1);
    add(
      a,
      b,
      R,
      PROFILE[kind].map((v) => v * s),
      kind === 'weld' ? 0.6 : 0.2,
      0,
    );
  };
  //
  const onWorld = (e) => {
    const n = e.group != null ? nodes?.byId?.get(e.group) : null;
    if (!n) return e;
    //
    let m = n.rest;
    if (n.moving && world.fAt && film?.shots)
      for (const [i, sh] of film.shots.entries()) {
        const w = [].concat(sh.effects?.[e.id] ?? sh.effects?.[e.group] ?? []);
        const st = world.evaluate(world.fAt(sh.start + (w.length ? (w[0] + w[1]) / 2 : sh.duration / 2), i));
        if (st.on?.get?.(n) !== 0 && (w.length || !nodes.gated?.has(e.id))) {
          m = st.node(n);
          break;
        }
      }
    const p = A.m4p(m, e.position || e.pos || [0, 0, 0]);
    return {
      ...e,
      position: p,
      end: isV(e.end) ? A.m4p(m, e.end) : undefined,
      direction: isV(e.direction) ? A.m4d(m, e.direction) : undefined,
    };
  };
  for (const e of assembly.melts || []) source(e, 'melt');
  for (const e of assembly.welds || []) source(e, 'weld');
  for (const e of assembly.vents || []) source({ ...e, type: 'vent' });
  for (const e of assembly.effects || [])
    if (!e.attach) {
      source(e);
      seen.add(e.id);
    }
  for (const l of [...(plan.lights || []), ...(assembly.lights || [])])
    if (!l.attach) {
      const w = onWorld(l);
      if (w && PROFILE[l.kind]) source(w);
    }
  for (const s of plan.sparks || []) {
    const w = onWorld(s);
    if (w) source({ ...w, type: kindOf(s, 'sparks') === 'weld' ? 'weld' : 'sparks' });
  }
  for (const e of [...(plan.events || []), ...(S?.events || [])]) if (isV(e.position)) source({ range: 40, ...e });
  //
  if (S?.effects && world.fAt && film) {
    let n = 0;
    for (const [i, sh] of film.shots.entries())
      for (const u of [0.25, 0.6]) {
        let st;
        try {
          st = world.evaluate(world.fAt(sh.start + sh.duration * u, i));
        } catch {
          continue;
        }
        for (const e of st.effects || []) {
          const key = e.id ?? n;
          if (e.type === 'sparks' || e.type === 'plume' || seen.has(key)) continue;
          seen.add(key);
          n++;
          source(e);
        }
        for (const l of st.lights || [])
          if ((l.kind === 'melt' || l.kind === 'weld') && !seen.has('L' + l.id)) {
            seen.add('L' + l.id);
            source(l);
          }
      }
  }
  //
  out.sort((p, q) => q.prio - p.prio || q.radius - p.radius);
  const keep = [];
  for (const c of out) {
    if (c.prio < 2 && keep.some((o) => A.len(A.sub(o.a, c.a)) < o.radius * 0.5 && o.radius >= c.radius)) continue;
    keep.push(c);
    if (keep.length >= MAXC) break;
  }
  return keep;
}

//
const BAKE = /* wgsl */ `
@group(0) @binding(0) var dens: texture_3d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn rm_bake(@builtin(global_invocation_id) g: vec3u) {
  let N = f32(textureDimensions(dens).x); let c = (vec3f(g) + 0.5) / N;
  var sum = 0.0; var m = vec3f(0.0);
  for (var k = 0; k < 18; k++) {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / 18.0; let r = sqrt(1.0 - z * z); let a = f32(k) * 2.39996;
    let d = vec3f(r * cos(a), z, r * sin(a));
    var T = 1.0; var t = 1.5; var stp = 1.0;
    for (var j = 0; j < 9; j++) { let q = c + d * (t / N); if (any(q < vec3f(0)) || any(q > vec3f(1))) { break; }
      T *= exp(-2.5 * stp * textureSampleLevel(dens, smp, q, 0.0).a); t += stp; stp *= 1.25; }
    sum += T; m += d * T;
  }
  textureStore(dst, g, vec4f(m / 18.0 + 0.5, sum / 18.0));
}`;

function openGrid(world) {
  if (!world.staticCount) return null;
  const n = 48,
    u = world.solids,
    f = new Float32Array(u.buffer, u.byteOffset, u.length),
    cs = [[], [], []];
  for (let i = 0; i < world.staticCount; i++) for (let k = 0; k < 3; k++) cs[k].push(f[i * 16 + k]);
  cs.forEach((c) => c.sort((a, b) => a - b));
  const q = (c, t) => c[Math.min(c.length - 1, Math.floor(t * c.length))];
  const lo = cs.map((c) => q(c, 0.02)),
    hi = cs.map((c) => q(c, 0.98));
  const vox = Math.max(0.25, (Math.max(...hi.map((v, k) => v - lo[k])) / n) * 1.2);
  return {
    dim: [n, n, n],
    vox,
    min: lo.map((v, k) => (v + hi[k]) / 2 - (n * vox) / 2),
    size: [1, 1, 1].map(() => n * vox),
  };
}

//
//
//
const C0 = 8,
  P0 = C0 + MAXC * 3,
  I0 = P0 + 32;
const sceneWgsl = (g, b) => /* wgsl */ `
@group(${g}) @binding(${b}) var<storage, read> rmS: array<vec4f>;
fn rm_causes(wp: vec3f, n: vec3f) -> vec4f {
  var o = vec4f(0.0); let cnt = min(u32(rmS[0].x), ${MAXC}u);
  for (var k = 0u; k < cnt; k++) {
    let j = ${C0}u + k * 3u; let a = rmS[j]; let e = rmS[j + 1u]; let ab = e.xyz - a.xyz;
    let d = a.xyz + ab * clamp(dot(wp - a.xyz, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0) - wp;
    let r2 = dot(d, d); if (r2 >= a.w * a.w) { continue; }
    let r = sqrt(r2); let x = r / a.w;
    let face = mix(saturate(dot(n, d / max(r, 1e-3)) * 0.7 + 0.45), 1.0, e.w);
    let wide = (1.0 - x) * (1.0 - x); let core = 1.0 - smoothstep(0.0, 0.6, x);
    let kk = rmS[j + 2u];
    //                                                                                     
    let shaped = select(vec4f(core * 0.7 + wide * 0.5, wide, wide, core * core), vec4f(wide), rmS[0].w > f32(k));
    o += shaped * kk * face;
  }
  return 1.0 - exp(-1.5 * max(o, vec4f(0.0)));
}
fn rm_expose(i: MkIn, wn: vec3f, vis: f32, toRest: mat3x3f) -> MkIn {
  var o = i;
  if (rmS[1].w > 0.0) { o.uvExp = toRest * rmS[1].xyz; o.uvDose = saturate(0.5 + 0.5 * rmS[1].w * dot(wn, rmS[1].xyz)) * vis; }
  if (rmS[2].w > 0.0) { o.ram = toRest * rmS[2].xyz; o.ramDose = saturate(0.3 + 0.5 * rmS[2].w * max(dot(wn, rmS[2].xyz), 0.0)) * vis; }
  return o;
}
fn rm_merge(i: MkIn, c: vec4f) -> MkIn { var o = i; o.heat = max(i.heat, c.x); o.deposit = max(i.deposit, c.y); o.soot = max(i.soot, c.z); o.slag = max(i.slag, c.w); return o; }
`;
const sceneOpenWgsl = (g, b) => /* wgsl */ `
@group(${g}) @binding(${b}) var rmVol: texture_3d<f32>;
@group(${g}) @binding(${b + 1}) var rmLin: sampler;
fn rm_open(wp: vec3f, n: vec3f) -> f32 {
  if (rmS[3].w <= 0.0) { return 1.0; }
  let c = (wp + n * rmS[3].w * 1.5 - rmS[3].xyz) * rmS[4].xyz; let e = min(c, 1.0 - c);
  let w = smoothstep(0.0, 0.06, min(e.x, min(e.y, e.z))); if (w <= 0.0) { return 1.0; }
  let v = textureSampleLevel(rmVol, rmLin, c, 0.0);
  return mix(1.0, clamp(v.a * 1.25 + dot(v.xyz - 0.5, n) * 1.5, 0.05, 1.0), w);
}
`;

//
function body(call, withId) {
  return /* wgsl */ `
  let ca = textureLoad(rmA, pix, 0); let cb = textureLoad(rmB, pix, 0); let cc = textureLoad(rmC, pix, 0); let cid = textureLoad(rmE, pix, 0).x;
  //                                
  var wq = vec4f(0.0, 0.0, 0.0, 1.0);   //                      
  var wo = vec3f(0.0); var bq = vec4f(0.0, 0.0, 0.0, 1.0); var bo = vec3f(0.0); //                   
  if (body != 0u) { let B = roots[u32(F.sunCol.w) + body - 1u]; wo = B.c; wq = B.q; let ri = ${I0}u + (body - 1u) * 2u; bo = rmS[ri].xyz; bq = rmS[ri + 1u]; }
  let iq2 = qinv(wq);
  let rel = rd * depth;
  let restC = qrot(iq2, s.c + F.cam.xyz - wo);
  let restP = qrot(iq2, wp - wo);
  let pv0 = 1.0 - smoothstep(0.5, 2.0, fp0 / max(midsz * 2.0, 1e-3));
  if (grain && kind == 0u) { n = normalize(n + (qrot(s.q, tu) * r1 + qrot(s.q, tv) * (rnd(cs, 505u) - 0.5)) * 0.045 * pv0); }
  let rw = mat3x3f(qrot(wq, vec3f(1, 0, 0)), qrot(wq, vec3f(0, 1, 0)), qrot(wq, vec3f(0, 0, 1)));
  let rb = mat3x3f(qrot(bq, vec3f(1, 0, 0)), qrot(bq, vec3f(0, 1, 0)), qrot(bq, vec3f(0, 0, 1)));
  let rn = normalize(qrot(iq2, n));
  let wr = bo + rb * restP; let wnr = rb * rn;

  var ku = fc; var ke = fe; var flags = 0u;
  if (fwrap) { flags = 2u; }
  else if (cap) { flags = 2u; let R_ = s.h.xz * select(1.0, s.tx, hit.n.y > 0.0); if (s.h.x > 12.0) { ku = lp.xz + R_; ke = R_ * 2.0; flags = 0u; } else { ku = uv; } }
  else if (kind == 3u) { let circ = 6.2831853 * s.h.x; ku = uv + vec2f(circ * 0.5, circ * 0.25); ke = vec2f(circ, circ * 0.5); flags = 2u; }
  else if (ke.x <= 0.0) { ku = uv; }
  let known = ke.x > 0.0 && ke.y > 0.0;
  if (known) { ku = clamp(ku, vec2f(0.0), ke); } else { ke = vec2f(0.0); }

  let tuR = normalize(qrot(iq2, qrot(s.q, tu))); let tvR = qrot(iq2, qrot(s.q, tv));
  let Tn = normalize(tuR - rn * dot(tuR, rn) + vec3f(1e-5, 1e-5, 0.0));
  let cr = normalize(cross(rn, Tn)); let Bn = select(cr, -cr, dot(cr, tvR) < 0.0);
  let pc = vec2f(g.xy) + 0.5;
  let dn_ = min(dot(rd, n), -0.1 * length(rd));
  let ex = viewRay(pc + vec2f(1.0, 0.0)) - rd; let ey = viewRay(pc + vec2f(0.0, 1.0)) - rd;
  let dpx = qrot(iq2, (ex - rd * (dot(ex, n) / dn_)) * depth); let dpy = qrot(iq2, (ey - rd * (dot(ey, n) / dn_)) * depth);

  let slot = rmS[${P0}u + mi];
  let open = rm_open(wr, wnr);
  var I = mk_default_in(restP, rn, fp, bitcast<u32>(slot.y));
  I.tangent = Tn; I.btan = Bn; I.dpx = dpx; I.dpy = dpy;
  I.duvx = vec2f(dot(dpx, Tn), dot(dpx, Bn)); I.duvy = vec2f(dot(dpy, Tn), dot(dpy, Bn));
  let fseed = hsh(cs, fid + 77u);
  I.uv = ku; I.ext = ke; I.flags = flags; I.seed = rnd(fseed, 902u);
  I.edge = min(max(edge, 0.0), 100.0); I.ao = ao; I.age = age; I.heat = heat;
  I = rm_expose(I, wnr, mix(0.4, 1.0, open), transpose(rb));
  let wc = rm_causes(wr, wnr);
  I = rm_merge(I, wc);

  //                                                                                     
  let cellS = rmS[5].x;
  let bp = select(restP, restC, grain) / cellS + vec3f(0.43, 0.77, 0.13);
  let band = floor(bp.y); let boffs = rnd(u32(band + 1048576.0), 3u);
  let cellv = vec3u(vec3i(floor(vec3f(bp.x / 3.0 + boffs, band, bp.z / 3.0 + boffs * 1.7))) + 1048576);
  let grpId = select(cs, hsh(hsh(cellv.x, cellv.y), cellv.z), grain) | 1u;

  var X: MkExtra;
  X.state = 1.0; X.time = F.cam.w; X.moving = select(0.0, 1.0, body != 0u); X.inst = body; X.grains = 1u;
  if (grain) { X.level = 1u + u32(clamp(floor(log2(max(s.pitch, 1e-3) / max(midsz * 2.0, 1e-3)) + 1.0), 0.0, 9.0) * select(0.0, 1.0, s.pitch > 0.0)); }
  X.palette = mi; X.paletteColor = M.col.rgb; X.paletteRough = M.col.a; X.paletteMetal = M.emi.a;
  X.open = open; X.pos = rel; X.wpos = wr; X.wn = wnr; X.toWorld = rw; X.restToWorld = rb; X.causes = wc;
  let smallE = min(ke.x, ke.y);
  X.layoutScale = rmS[5].y * select(1.0, exp2(clamp(floor(log2(max(smallE, 1.0) / 80.0)), 0.0, 4.0)), known);
  X.batch = grpId; X.batchSeed = rnd(grpId, 901u);
  X.color = vec4f(M.col.rgb, 1.0); X.emit = cc.rgb;

  var Rf: MkRelief;
  Rf.palette = mi; Rf.color = M.col.rgb; Rf.rough = M.col.a; Rf.metal = M.emi.a; Rf.recipe = sRec(s); Rf.kind = kind;
  let side = grain && kind == 0u && abs(hit.n.y) < 0.5;
  Rf.bits = select(0u, 1u, grain) | select(0u, 2u, fwrap) | select(0u, 4u, cap) | select(0u, 8u, side) | select(0u, 16u, body != 0u) | select(0u, 32u, runSide);
  Rf.center = restC; Rf.half = s.h; Rf.seed = cs; Rf.pitch = s.pitch; Rf.open = open;
  Rf.heat = heat; Rf.solid = sd; Rf.face = fseed; Rf.x = X;
  var Cl: MkClassic;
  Cl.albedo = cb.rgb * cb.rgb; Cl.rough = ca.w; Cl.metal = cb.a; Cl.n = normalize(qrot(iq2, ca.xyz) + vec3f(0, 1e-7, 0)); Cl.ao = cc.a; Cl.emit = cc.rgb;

  let O = ${call};
  let sN = rm_ok3(O.s.n, rn);
  var wn_ = rw * sN; if (dot(wn_, wn_) < 1e-8) { wn_ = n; } wn_ = normalize(wn_);
  var ad = rw * rm_ok3(O.s.anisoDir, Tn); if (dot(ad, ad) < 1e-8) { ad = rw * Tn; }
  alb = saturate(rm_ok3(O.s.albedo, Cl.albedo)); rough = saturate(rm_ok(O.s.rough, Cl.rough)); metal = saturate(rm_ok(O.s.metal, Cl.metal));
  ao = saturate(rm_ok(O.occl, Cl.ao)); n = wn_;
  var em = clamp(rm_ok3(O.emit, vec3f(0.0)), vec3f(0.0), vec3f(16000.0));
  if (grain && fade < 1.0) {
    let Av = F.mats[min(sFaces(s), 31u)];
    if (dot(Av.emi.rgb, Av.emi.rgb) == 0.0) { alb = mix(Av.col.rgb * 0.9, alb, fade); rough = mix(Av.col.a, rough, fade); metal = mix(Av.emi.a, metal, fade); }
    ao = mix(1.0, ao, fade); n = normalize(mix(rw * rn, n, fade));
  }
  //                         
  let wk = smoothstep(0.02, 0.25, max(cc.r, max(cc.g, cc.b))) * select(1.0, 0.0, glow > 0.0);
  alb = mix(alb, Cl.albedo, wk); rough = mix(rough, Cl.rough, wk); metal = mix(metal, Cl.metal, wk); ao = mix(ao, Cl.ao, wk);
  n = normalize(mix(n, ca.xyz, wk));
  let sub = smoothstep(0.15, 1.5, fp / max(midsz, 1e-3));
  rough = clamp(sqrt(rough * rough + sub * 0.12), 0.05, 1.0);
  textureStore(gA, pix, vec4f(n, rough));
  textureStore(gB, pix, gp_albedo(alb, metal));
  textureStore(gC, pix, vec4f(min(cc.rgb + em, vec3f(16000.0)), ao));
  textureStore(rmL, pix, saturate(vec4f(rm_ok3(vec3f(O.s.aniso, O.s.coat, O.s.coatRough), vec3f(0)), rm_ok(O.s.sheen, 0.0))));
  textureStore(rmSrc, pix, gp_source(0u, normalize(ad), saturate(rm_ok(O.s.f0, 0.04)), 0.0, 0u));
  ${withId ? 'textureStore(gE, pix, vec4u((cid & 0xffff00ffu) | (u32(saturate(mix(rm_ok(O.selfShadow, 0.0), f32((cid >> 8u) & 255u) / 255.0, wk)) * 255.0) << 8u)));' : ''}
}
`;
}

function shaderCode(materials, withId) {
  const cut = RESOLVE.indexOf('@compute @workgroup_size'),
    stop = RESOLVE.indexOf('let isEmis');
  const sky = /if \(id == 0u\) \{[^}]*\}/;
  if (cut < 0 || stop < cut || !sky.test(RESOLVE)) throw new Error('reliefmat: unexpected RESOLVE layout');
  let head = RESOLVE.slice(0, cut)
    .replace(/^(diagnostic|enable|requires)[^;]*;/gm, '')
    .replace(/@group\(0\) @binding\(9\)[^\n]*\n/, '');
  //
  const h0 = head.search(/\/\/ Directional streak noise/);
  if (h0 > 0) {
    head = head.slice(0, h0).replace(/@group\(0\) @binding\(1[1-4]\)[^\n]*\n/g, '');
  }
  if (!withId) head = head.replace(/@group\(0\) @binding\(10\)[^\n]*\n/, '');
  let geo = RESOLVE.slice(cut, RESOLVE.indexOf('\n', stop))
    .replace('fn resolve(', 'fn rm_resolve(')
    .replace(sky, 'if (id == 0u) { return; }')
    .replace(
      /(let li = [^;]*;)/,
      '$1\n  let rmK = textureLoad(rmE, pix, 0).x & 255u; if (rmK == 0u || rmK > 16u) { return; }',
    );
  let iface = createIface() + RELIEF_IFACE,
    mat,
    call;
  if (materials.reliefWgsl) {
    mat = materials.reliefWgsl({ group: 1, base: 0, stage: 'compute', iface });
    for (const s of ['MkRelief', 'MkClassic', 'MkExtra', 'MkOut'])
      if (new RegExp(`struct\\s+${s}\\b`).test(mat)) iface = iface.replace(new RegExp(`struct ${s} \\{[^}]*\\};?`), '');
    call = 'of_relief(I, normalize(qrot(iq2, -rd)), Rf, Cl)';
  } else {
    mat = materials.wgsl({ group: 1, base: 0, stage: 'compute' });
    call = 'of_material(I, normalize(qrot(iq2, -rd)), X)';
  }
  return (
    'diagnostic(off, derivative_uniformity);\n' +
    head +
    SHARED_STRUCTS +
    GPACK +
    iface +
    '\n' +
    mat +
    '\n' +
    sceneWgsl(0, 16) +
    sceneOpenWgsl(0, 17) +
    /* wgsl */ `
@group(0) @binding(19) var rmA: texture_2d<f32>;
@group(0) @binding(20) var rmB: texture_2d<f32>;
@group(0) @binding(21) var rmC: texture_2d<f32>;
@group(0) @binding(22) var rmE: texture_2d<u32>;
@group(0) @binding(23) var rmL: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(24) var rmSrc: texture_storage_2d<rgba32uint, write>;
fn rm_ok(v: f32, d: f32) -> f32 { return select(d, v, (bitcast<u32>(v) & 0x7f800000u) != 0x7f800000u); }
fn rm_ok3(v: vec3f, d: vec3f) -> vec3f { return vec3f(rm_ok(v.x, d.x), rm_ok(v.y, d.y), rm_ok(v.z, d.z)); }
` +
    geo +
    '\n  if (isEmis || rm_slot(mi) < 0.0) { return; }\n' +
    body(call, withId) +
    'fn rm_slot(i: u32) -> f32 { return rmS[' +
    P0 +
    'u + i].x; }\n'
  );
}

//
const FIXED = {
  2: 'mid',
  3: 'dark',
  4: 'steel',
  5: 'alu',
  6: 'copper',
  7: 'gold',
  8: 'white',
  9: 'accent',
  10: 'girder',
  12: 'window',
  13: 'black',
  14: 'foil',
  15: 'quay',
  16: 'girder-dark',
  17: 'grate',
  22: 'lamp',
  23: 'nav-red',
  24: 'nav-white',
  25: 'ember',
  29: 'nav-green',
};
export function slotNames(mats) {
  return mats.map((m, i) => {
    if (m.name) return m.name;
    if (FIXED[i]) return FIXED[i];
    if (m[5] && m[5].some((v) => v > 0)) return 'emissive';
    const l = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2],
      ch = Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]);
    if (m[4] > 0.5) return 'metal';
    return ch > 0.18 ? 'paint-accent' : l > 0.42 ? 'paint-light' : l > 0.14 ? 'paint-mid' : 'paint-dark';
  });
}

//
export function wantsSceneMaterials(config, materials, assembly = {}) {
  return !!(
    materials.attachScene ||
    config.worldCauses ||
    assembly.causes?.length ||
    assembly.materialExposure ||
    (config.reliefMaterials && (materials.relief || materials.reliefWgsl))
  );
}

function layoutFor(code, vis) {
  const E = [];
  for (const m of code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*\w+\s*:\s*([^;]+);/g)) {
    const b = +m[1],
      sp = m[2] || '',
      t = m[3];
    let e;
    if (sp.includes('uniform')) e = { buffer: {} };
    else if (sp.includes('storage')) e = { buffer: { type: 'read-only-storage' } };
    else if (t.startsWith('sampler')) e = { sampler: {} };
    else if (t.startsWith('texture_storage_2d'))
      e = { storageTexture: { access: 'write-only', format: t.match(/<(\w+)/)[1] } };
    else if (t === 'texture_depth_2d') e = { texture: { sampleType: 'depth' } };
    else
      e = {
        texture: {
          sampleType: t.includes('u32') ? 'uint' : 'float',
          viewDimension: t.includes('3d') ? '3d' : t.includes('array') ? '2d-array' : '2d',
        },
      };
    E.push({ binding: b, visibility: vis, ...e });
  }
  return E;
}

//
export async function attachSceneMaterials({
  device,
  shader,
  config,
  materials,
  grains,
  relief,
  reliefMod = {},
  world,
  assembly = {},
  plan,
  film,
}) {
  if (!wantsSceneMaterials(config, materials, assembly)) return null;
  const t0 = performance.now(),
    S = world.S,
    opt = config.reliefMatConfig || {};
  const route = !!(config.reliefMaterials && (materials.relief || materials.reliefWgsl) && grains.count);
  const derived = assembly.autoCauses ?? config.worldCauses ?? !!config.reliefMaterials;
  const causes = sceneCauses({ plan, assembly, world, film, derived: !!derived, gain: opt.causes ?? 1 });
  const ex = assembly.materialExposure || {};
  let sun = ex.sun,
    ram = ex.debris || ex.ram;
  const amt = ex.amount ?? 1;
  if (derived && !sun && film.shots.length) {
    let v = [0, 0, 0];
    for (const sh of film.shots) v = A.madd(v, film.sunAt(sh.start + sh.duration / 2).dir, 1);
    sun = A.len(v) > 1e-3 ? A.norm(v) : film.sunAt(0).dir;
  }
  if (derived && !ram) ram = isV(plan.frame?.bow) ? plan.frame.bow : isV(plan.forward) ? plan.forward : [1, 0, 0];
  const moving = (relief.moving || []).map((m) => {
    const rest = m.rest || world.W.nodes[m.nodeIndex]?.rest || A.m4id();
    const u = m.solids,
      f = new Float32Array(u.buffer, u.byteOffset, u.length),
      lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (let i = 0; i < u.length; i += 16) {
      const r = Math.hypot(f[i + 8], f[i + 9], f[i + 10]);
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], f[i + k] - r);
        hi[k] = Math.max(hi[k], f[i + k] + r);
      }
    }
    return { ...m, rest, bounds: m.bounds || { min: lo, max: hi } };
  });
  const mats = S.solids.materials,
    names = relief.names || reliefMod.SLOT_NAMES || reliefMod.slotNames?.(mats, plan) || slotNames(mats);
  S.solids.names = names;
  S.causes = causes.map((c) => ({
    a: c.a,
    b: c.b,
    radius: c.radius,
    heat: c.k[0],
    deposit: c.k[1],
    soot: c.k[2],
    slag: c.k[3],
  }));
  S.exposure = { sun, debris: ram };
  await materials.attachScene?.({
    scene: S,
    plan,
    assembly,
    causes: S.causes,
    exposure: S.exposure,
    relief: { statics: relief.statics, moving, materials: mats, names },
  });
  if (!route && !derived && !causes.length && !assembly.materialExposure) return null;
  const insts = world.instances,
    I1 = I0 + moving.length * 2,
    rows = new Float32Array((I1 + insts.length * 3) * 4);
  const put = (r, v) => rows.set(v, r * 4);
  put(0, [causes.length, I1, insts.length, causes.filter((c) => c.prio === 2).length]);
  if (sun) put(1, [...A.norm(sun), amt]);
  if (ram) put(2, [...A.norm(ram), amt]);
  put(5, [opt.batchSize ?? 40, opt.layoutScale ?? 1, 0, 0]);
  causes.forEach((c, i) => {
    put(C0 + i * 3, [...c.a, c.radius]);
    put(C0 + i * 3 + 1, [...c.b, c.face]);
    put(C0 + i * 3 + 2, c.k);
  });
  const map = materials.relief && typeof materials.relief === 'object' ? materials.relief : {};
  for (let i = 0; i < 32; i++) {
    let v = map instanceof Map ? (map.get(i) ?? map.get(names[i])) : (map[i] ?? map[names[i]]);
    if (typeof v === 'string') v = materials.finishId(v);
    const off = v == null ? !materials.reliefWgsl : v < 0;
    put(P0 + i, [off ? -1 : 0, 0, 0, 0]);
    new Uint32Array(rows.buffer)[(P0 + i) * 4 + 1] = off ? 0 : (v ?? 0) >>> 0;
  }
  moving.forEach((m, i) => {
    const p = A.m4split(m.rest);
    put(I0 + i * 2, [...p.position, 0]);
    put(I0 + i * 2 + 1, p.quat);
  });
  insts.forEach((I, i) => {
    const m = I.rest;
    for (let r = 0; r < 3; r++) put(I1 + i * 3 + r, [m[r], m[4 + r], m[8 + r], m[12 + r]]);
  });
  const BU = GPUBufferUsage,
    TU = GPUTextureUsage,
    C = GPUShaderStage.COMPUTE,
    lin = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const own = [],
    keep = (x) => (own.push(x), x);
  const mod = (c, l) => shader(c, l),
    V = derived || route ? openGrid(grains.world) : null;
  const n = V ? V.dim[0] : 1;
  const vol = keep(
    device.createTexture({
      label: 'relief open',
      size: [n, n, n],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
    }),
  );
  const jobs = [];
  if (V) {
    put(3, [...V.min, V.vox]);
    put(4, [1 / V.size[0], 1 / V.size[1], 1 / V.size[2], 0]);
    const dens = device.createTexture({
      size: V.dim,
      dimension: '3d',
      format: 'rgba8unorm',
      usage: TU.COPY_DST | TU.TEXTURE_BINDING,
    });
    device.queue.writeTexture(
      { texture: dens },
      voxelize(grains.world, V, V.vox),
      { bytesPerRow: n * 4, rowsPerImage: n },
      V.dim,
    );
    jobs.push(
      (async () => {
        const p = await device.createComputePipelineAsync({
          label: 'rm_bake',
          layout: 'auto',
          compute: { module: await mod(BAKE, 'rm bake') },
        });
        const e = device.createCommandEncoder(),
          c = e.beginComputePass();
        c.setPipeline(p);
        c.setBindGroup(
          0,
          device.createBindGroup({
            layout: p.getBindGroupLayout(0),
            entries: [dens.createView(), lin, vol.createView()].map((resource, binding) => ({ binding, resource })),
          }),
        );
        c.dispatchWorkgroups(n / 4, n / 4, n / 4);
        c.end();
        device.queue.submit([e.finish()]);
        device.queue.onSubmittedWorkDone().then(() => dens.destroy());
      })(),
    );
  }
  const sbuf = keep(
    device.createBuffer({ label: 'material scene', size: rows.byteLength, usage: BU.STORAGE | BU.COPY_DST }),
  );
  device.queue.writeBuffer(sbuf, 0, rows);
  const volV = vol.createView();
  let pipe = null,
    T = null,
    G = null,
    scratch = [];
  const link = {
    layout: (b) => [
      { binding: b, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: b + 1, visibility: C, texture: { viewDimension: '3d' } },
      { binding: b + 2, visibility: C, sampler: {} },
    ],
    bind: (b) => [
      { binding: b, resource: { buffer: sbuf } },
      { binding: b + 1, resource: volV },
      { binding: b + 2, resource: lin },
    ],
    wgsl: (g, b) => sceneWgsl(g, b) + sceneOpenWgsl(g, b + 1),
    enabled: route,
    causes: causes.length,
    ms: 0,
    resize(t) {
      T = t;
      G = null;
      scratch.forEach((x) => x.destroy());
      scratch = [];
    },
    encode(enc) {
      if (!pipe || !link.enabled || !T) return;
      const src = ['normal', 'albedo', 'emission', 'id'];
      if (!G) {
        scratch = src.map((k) =>
          device.createTexture({
            size: [T.width, T.height],
            format: T[k].format,
            usage: TU.COPY_DST | TU.TEXTURE_BINDING,
          }),
        );
        const R = {
          ...grains.inner(),
          6: T.views.normal,
          7: T.views.albedo,
          8: T.views.emission,
          10: T.views.id,
          16: sbuf,
          17: volV,
          18: lin,
          23: T.views.lobes,
          24: T.views.source,
        };
        scratch.forEach((s, i) => (R[19 + i] = s.createView()));
        G = device.createBindGroup({
          layout: pipe.L0,
          entries: pipe.E.map((e) => ({
            binding: e.binding,
            resource: R[e.binding] instanceof GPUBuffer ? { buffer: R[e.binding] } : R[e.binding],
          })),
        });
      }
      src.forEach((k, i) => enc.copyTextureToTexture({ texture: T[k] }, { texture: scratch[i] }, [T.width, T.height]));
      const c = enc.beginComputePass({ label: 'relief materials' });
      c.setPipeline(pipe.p);
      c.setBindGroup(0, G);
      c.setBindGroup(1, pipe.g1);
      c.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      c.end();
    },
    ready: null,
    dispose() {
      [...own, ...scratch].forEach((x) => x.destroy());
    },
  };
  if (route)
    jobs.push(
      (async () => {
        try {
          const code = shaderCode(materials, device.limits.maxStorageTexturesPerShaderStage >= 6),
            E = layoutFor(code.slice(0), C);
          const L0 = device.createBindGroupLayout({ entries: E }),
            L1 = device.createBindGroupLayout({ entries: materials.layoutEntries?.({ base: 0, visibility: C }) || [] });
          const p = await device.createComputePipelineAsync({
            label: 'rm_resolve',
            layout: device.createPipelineLayout({ bindGroupLayouts: [L0, L1] }),
            compute: { module: await mod(code, 'relief materials'), entryPoint: 'rm_resolve' },
          });
          pipe = {
            p,
            L0,
            E,
            g1: device.createBindGroup({ layout: L1, entries: materials.bindEntries?.({ base: 0 }) || [] }),
          };
        } catch (e) {
          console.error('relief materials disabled: ' + e.message);
          if (opt.strict) throw e;
        }
      })(),
    );
  link.ready = Promise.all(jobs).then(() => {
    link.ms = Math.round(performance.now() - t0);
    return link;
  });
  link.ready.catch(() => {});
  grains.reliefMaterials = link;
  LINKS.set(materials, link);
  return link;
}
