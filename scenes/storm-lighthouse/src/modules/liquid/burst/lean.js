import { EVAL, FRONT, ACCUM, MIST, COMP } from './shaders.js';

export const SMALL = 256;
const FIXS = 'const BFIX: f32 = 8192.0;\n';

const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('burst shader changed: ' + a.slice(0, 40));
  return s.replace(a, () => b);
};
const cut = (s, a, b) => {
  const i = s.indexOf(a),
    j = b ? s.indexOf(b, i) : s.length;
  if (i < 0 || j < 0) throw new Error('burst shader changed: ' + a);
  return s.slice(i, j);
};

export const ARG0 = [4, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0];
const GAIN = (ACCUM.match(/fn gain\(cl: f32\) -> f32 \{[^\n]*\}/) || [''])[0];

export function build() {
  if (!GAIN) throw new Error('burst shader changed: gain');
  const NB = '(u.n.y + u.n.z)';
  const nB = 'u.n.y';
  let ev = swap(
    EVAL,
    'if (s.ok == 0.0 || s.at.x < 0.01) { OUT[i] = o; return; }',
    'if (s.ok == 0.0 || s.at.x < 0.01) { return; }',
  );
  ev = swap(
    ev,
    '@group(1) @binding(3) var<storage, read_write> OUT: array<Nd>;',
    `@group(1) @binding(3) var<storage, read_write> OUT: array<Nd>;
@group(1) @binding(6) var<storage, read_write> ARG: array<atomic<u32>>;
@group(1) @binding(7) var<storage, read_write> LIVE: array<u32>;
${GAIN}`,
  );
  ev = swap(
    ev,
    '  OUT[i] = o;\n}',
    `  if (a <= 0.0) { return; }
  OUT[i] = o;
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
  if (i < ${NB}) {
    if (i < ${nB}) { LIVE[atomicAdd(&ARG[16], 1u)] = i; } else { LIVE[(${NB} - 1u) - atomicAdd(&ARG[17], 1u)] = i; }
    if (a * gain(clump) >= 0.35 && z >= 1.0) { LIVE[${NB} + atomicAdd(&ARG[1], 1u)] = i; }
  } else if (z >= 2.0) { LIVE[(2u * ${NB}) + atomicAdd(&ARG[9], 1u)] = i; }
}`,
  );
  const head = cut(ACCUM, '', '@group(2) @binding(2) var front');
  const live = '@group(2) @binding(4) var<storage, read> LIVE: array<u32>;\n';
  const fr = live + swap(FRONT, 'let n = N[ii];', `let n = N[LIVE[${NB} + ii]];`);
  const mi =
    live + swap(MIST, 'let i = u.n.y + u.n.z + ii; if (i >= u.n.x) { return o; }', `let i = LIVE[(2u * ${NB}) + ii];`);
  let body = cut(ACCUM, '  let h = rnd3(i, j);', '  let q = quad(vi);');
  body = body.replaceAll('{ return o; }', '{ return; }');
  const tail = cut(ACCUM, '  let tau = min(', '  o.e = vec4f(');
  const cs =
    head +
    FIXS +
    /* wgsl */ `
@group(2) @binding(2) var front: texture_2d<f32>;
@group(2) @binding(3) var<storage, read_write> ACC: array<atomic<u32>>;
@group(2) @binding(4) var<storage, read> LIVE: array<u32>;
@group(2) @binding(5) var<storage, read_write> ARG: array<atomic<u32>>;
@group(2) @binding(6) var<storage, read_write> BIG: array<u32>;
@group(2) @binding(7) var<storage, read> CNT: array<u32>;
fn scr(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * frame.resolution.xy; }
fn add(o: u32, v: f32) { let f = u32(v + 0.5); if (f != 0u) { atomicAdd(&ACC[o], f); } }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let ch = u.n.w & 255u; let sc = u.n.w >> 8u;
  let nb = CNT[0] * ch; let ii = gid.x + gid.y * 65535u * 64u;
  if (ii >= nb + CNT[1] * sc) { return; }
  let body = ii < nb;
  var i: u32; var j: u32;
  if (body) { i = LIVE[ii / ch]; j = ii % ch; } else { i = LIVE[(${NB} - 1u) - (ii - nb) / sc]; j = (ii - nb) % sc; }
  let n = N[i];
${body}${tail}
  let c0 = frame.viewProj * vec4f(p, 1.0);
  let c1 = frame.viewProj * vec4f(p + sd * rr, 1.0);
  let c2 = frame.viewProj * vec4f(p + ax * hl, 1.0);
  let er = rr > pm * 3.0;
  let m = scr(c0); let e1 = scr(c1) - m; let e2 = scr(c2) - m;
  let bb = sqrt(e1 * e1 + e2 * e2);
  let res = vec2i(frame.resolution.xy);
  let lo = max(vec2i(ceil(m - bb - 0.5)), vec2i(0)); let hi = min(vec2i(floor(m + bb - 0.5)), res - 1);
  let sz = hi - lo + 1;
  if (min(c1.w, c2.w) < 0.5 || sz.x * sz.y > ${SMALL}) {
    BIG[atomicAdd(&ARG[5], 1u)] = select(u.n.y * ch + (i - u.n.y) * sc + j, i * ch + j, body);
    return;
  }
  if (any(hi < lo)) { return; }
  let det = e1.x * e2.y - e1.y * e2.x; if (abs(det) < 1e-6) { return; }
  let inv = mat2x2f(vec2f(e2.y, -e1.y), vec2f(-e2.x, e1.x)) * (1.0 / det);
  let iv = 1.0 / (0.5 + rr * 1.5); let zz = z - 0.3 - round(tolK * 4.0) * 0.4;
  let cf = colm * BFIX; let tf = tau * 1.9;
  for (var y = lo.y; y <= min(hi.y, lo.y + 256); y++) {
    for (var x = lo.x; x <= min(hi.x, lo.x + 256); x++) {
      let q = inv * (vec2f(f32(x), f32(y)) + 0.5 - m);
      let r2 = dot(q, q); if (r2 >= 1.0) { continue; }
      let vis = saturate((linearDepth(textureLoad(sceneDepthCopy, vec2i(x, y), 0)) - zz) * iv);
      if (vis <= 0.0) { continue; }
      var f = (1.0 - r2) * (1.0 - r2) * tf * vis;

      if (er) { let nz = volNoise(vec3f(q * 0.3 + h.xy * 7.0, h.x * 7.0));
        let soft = saturate(1.0 + ((nz.r - 0.5) * 2.2 + (nz.g - 0.5) * 1.2) * K_erode() * (0.5 + r2));
        let tornF = saturate(0.5 + (nz.a - 0.5) * 4.0 + (nz.g - 0.5) * 2.5 + (0.45 - r2) * 1.4) * 1.4;
        f *= mix(soft, tornF, (nzK - 1.0) / 3.0 * 0.8); }
      let fr = textureLoad(front, vec2i(x, y) / 2, 0).x;
      let k = select(1.0, exp(-max(z - (u.vw.x - fr), 0.0) / K_depthK()), fr > 0.0) + 0.01;
      let o = u32(x + y * res.x) * 6u; let wk = f * k; let fw = u32(f * BFIX + 0.5);
      if (fw == 0u) { continue; }
      add(o, cf.x * wk); add(o + 1u, cf.y * wk); add(o + 2u, cf.z * wk); add(o + 3u, wk * BFIX);
      atomicAdd(&ACC[o + 4u], fw); add(o + 5u, f * sheet * BFIX);
    }
  }
}`;
  let fs = cut(ACCUM, '@fragment');
  fs = swap(
    fs,
    'return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, w * k * behind, 0.0), vec4f(i.c.rgb * w, w));',
    'return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, 0.0, 0.0));',
  );
  let big = ACCUM.slice(0, ACCUM.indexOf('@fragment'));
  big = swap(
    big,
    '@group(2) @binding(2) var front: texture_2d<f32>;',
    '@group(2) @binding(2) var front: texture_2d<f32>;\n@group(2) @binding(3) var<storage, read> BIG: array<u32>;',
  );
  big = swap(
    big,
    '@builtin(instance_index) ii: u32) -> V {',
    '@builtin(instance_index) bi: u32) -> V {\n  let ii = BIG[bi];',
  );
  big = swap(big, ', @location(2) c: vec4f };', ' };');
  big += fs;
  const fin =
    head.slice(0, head.indexOf('@group(2) @binding(1)')) +
    /* wgsl */ `
@group(2) @binding(1) var<storage, read_write> ARG: array<u32>;
@group(2) @binding(2) var<storage, read_write> CNT: array<u32>;
@group(2) @binding(3) var<storage, read_write> DSP: array<u32>;
@compute @workgroup_size(1) fn main() {
  CNT[0] = ARG[16]; CNT[1] = ARG[17];
  let g = (ARG[16] * (u.n.w & 255u) + ARG[17] * (u.n.w >> 8u) + 63u) / 64u;
  DSP[0] = min(g, 65535u); DSP[1] = (g + 65534u) / 65535u; DSP[2] = 1u;
}`;
  const res =
    FIXS +
    /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> ACC: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let o = (u32(fc.x) + u32(fc.y) * u32(frame.resolution.x)) * 6u;
  let w = ACC[o + 4u]; if (w == 0u) { discard; }
  let a = vec4f(f32(ACC[o]), f32(ACC[o + 1u]), f32(ACC[o + 2u]), f32(ACC[o + 3u]));
  let b = vec4f(f32(w), f32(ACC[o + 5u]), 0.0, 0.0);
  for (var k = 0u; k < 6u; k++) { ACC[o + k] = 0u; }
  return O(a / BFIX, b / BFIX);
}`;
  let comp = swap(
    COMP,
    'let A = textureLoad(tA, ip, 0); let B = textureLoad(tB, ip, 0); let C = textureLoad(tC, ip, 0);\n  let M = textureSampleLevel(tM, sampClamp, uv, 0.0);\n  if (B.x < 0.002 && M.w < 0.002) { discard; }',
    'let B = textureLoad(tB, ip, 0);\n  let M = textureSampleLevel(tM, sampClamp, uv, 0.0);\n  if (B.x < 0.002 && M.w < 0.002) { discard; }\n  let A = textureLoad(tA, ip, 0);',
  );
  comp = swap(
    comp,
    'var c = select(C.rgb / max(C.w, 1e-6), A.rgb / max(A.w, 1e-6), A.w > 1e-4);',
    'var c = A.rgb / max(A.w, 1e-6);',
  );
  return { ev, fr, mi, cs, big, fin, res, comp };
}

export function start(m, ctx, kit, seamCode, MAXB, ADD, OVER) {
  const S = build(),
    dev = kit.dev,
    C = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const st = { topology: 'triangle-strip' },
    F1 = 'r16float',
    F2 = 'rg16float';
  const T = [
    { format: 'rgba16float', blend: ADD },
    { format: F2, blend: ADD },
  ];
  const L = {
    e: kit.layout(['u', 'r', 'r', 'w', 't3', 'r', 'w', 'w'], C),
    f: kit.layout(['u', 'r', 'u', 'u', 'r'], VF),
    m: kit.layout(['u', 'r', 't2', 'u', 'r'], VF),
    c: kit.layout(['u', 'r', 't2', 'w', 'r', 'w', 'w', 'r'], C),
    b: kit.layout(['u', 'r', 't2', 'r'], VF),
    n: kit.layout(['u', 'w', 'w', 'w'], C),
    r: kit.layout(['w'], GPUShaderStage.FRAGMENT),
  };
  const comp = (label, code, g) =>
    dev.createComputePipelineAsync({
      label,
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, g),
      compute: {
        module: ctx.shader('// #include common\n// #include sceneinputs\n' + code, label),
        entryPoint: 'main',
      },
    });
  const p = Promise.all([
    kit.compute('lbEval', seamCode + kit.fogWGSL(1, 4) + S.ev, L.e, true),
    kit.render('lbFront', S.fr, L.f, [{ format: F1, blend: MAXB }], st),
    kit.render('lbAcc', S.big, L.b, T, st),
    kit.render('lbMist', S.mi, L.m, [{ format: 'rgba16float', blend: ADD }], st),
    kit.render('lbComp', S.comp, m.Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
    comp('lbSplat', S.cs, L.c),
    dev.createComputePipelineAsync({
      label: 'lbCount',
      layout: ctx.pipelineLayout(null, L.n, true),
      compute: { module: ctx.shader('// #include common\n' + S.fin, 'lbCount'), entryPoint: 'main' },
    }),
    kit.render('lbSum', S.res, L.r, T),
  ]);
  p.catch(() => {});
  return { L, p, F1, F2 };
}

export async function finish(m, X, hb, kb) {
  const kit = m.kit,
    B = GPUBufferUsage,
    L = X.L,
    M = m.m;
  const [pe, pf, pa, pm, pc, ps, pn, pr] = await X.p;
  Object.assign(m, { pe, pf, pa, pm, pc });
  const arg0 = new Uint32Array(ARG0),
    arg = kit.buffer(arg0, B.STORAGE | B.INDIRECT),
    dsp = kit.buffer(16, B.STORAGE | B.INDIRECT);
  const live = kit.buffer((2 * (M.nB + M.nS) + M.nT) * 4),
    cnt = kit.buffer(16);
  let big = null,
    cap = 0;
  const room = (n) => {
    big?.destroy();
    cap = n;
    big = kit.dev.createBuffer({ size: Math.max(16, n * 4), usage: B.STORAGE });
  };
  const ge = kit.group(L.e, [m.ub, hb, kb, m.nodes, kit.fogView, m.seam ? m.seam.buffer : hb, arg, live]);
  const gf = kit.group(L.f, [m.ub, m.nodes, m.ub, m.ub, live]),
    gb = (v) => kit.group(L.b, [m.ub, m.nodes, v, big]);
  const gn = kit.group(L.n, [m.ub, arg, cnt, dsp]);
  const groups = () => {
    const v = m.v;
    X.gc = kit.group(L.c, [m.ub, m.nodes, v[3], X.acc, live, arg, big, cnt]);
    X.gb = gb(v[3]);
  };
  X.resize = (w, h) => {
    X.acc?.destroy();
    X.acc = kit.dev.createBuffer({ size: w * h * 24, usage: B.STORAGE });
    const v = m.v;
    if (!big) room(M.nB * 10 + M.nS * 5);
    groups();
    X.gr = kit.group(L.r, [X.acc]);
    X.gm = kit.group(L.m, [m.ub, m.nodes, v[3], m.ub, live]);
  };
  X.free = () => {
    X.acc?.destroy();
    big?.destroy();
  };
  X.draw = (enc, engine) => {
    const v = m.v,
      need = M.nB * (m.uu[15] & 255) + M.nS * (m.uu[15] >> 8);
    if (need > cap) {
      room(need);
      groups();
    }
    for (const o of [4, 20, 36, 64]) enc.clearBuffer(arg, o, o === 64 ? 8 : 4);
    let p = kit.computePass(enc);
    p.setPipeline(pe);
    p.setBindGroup(1, ge);
    p.dispatchWorkgroups(Math.ceil(M.nT / 64));
    p.setBindGroup(2, gn);
    p.setPipeline(pn);
    p.dispatchWorkgroups(1);
    p.end();
    const pass = (views, pipe, grp, clear = true) => {
      const q = kit.renderPass(enc, views, clear);
      q.setPipeline(pipe);
      q.setBindGroup(2, grp);
      return q;
    };
    p = pass([v[3]], pf, gf);
    p.drawIndirect(arg, 0);
    p.end();
    p = pass([v[4]], m.bx, m.gx);
    p.draw(3);
    p.end();
    p = pass([v[3]], m.by, m.gy);
    p.draw(3);
    p.end();
    p = enc.beginComputePass({ label: 'lbSplat' });
    p.setPipeline(ps);
    p.setBindGroup(0, engine.globalBG);
    p.setBindGroup(1, engine.sceneInputBG);
    p.setBindGroup(2, X.gc);
    p.dispatchWorkgroupsIndirect(dsp, 0);
    p.end();
    p = pass([v[0], v[1]], pr, X.gr);
    p.draw(3);
    p.setPipeline(pa);
    p.setBindGroup(2, X.gb);
    p.drawIndirect(arg, 16);
    p.end();
    p = pass([v[5]], pm, X.gm);
    p.drawIndirect(arg, 32);
    p.end();
    p = pass([engine.views.color], pc, m.gc, false);
    p.draw(3);
    p.end();
  };
}
