export const FAST = { spacing: 5, tile: 0, slices: 16, cull: 1 };

const fail = (m) => {
  throw new Error(m);
};
const strip = (s) => s.replace(/\/\/[^\n]*/g, '');
const has = (s, name) => new RegExp(String.raw`(?<![.\w$])${name}\b`).test(s);
function close(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === '{') d++;
    else if (c === '}' && --d === 0) return k;
  }
  return fail('unbalanced braces');
}
function find(s, re, what, from = 0) {
  const m = re.exec(s.slice(from));
  if (!m) fail('missing ' + what);
  return { at: from + m.index, end: from + m.index + m[0].length, m };
}
function swap(s, re, to, what) {
  const f = find(s, re, what);
  return s.slice(0, f.at) + to + s.slice(f.end);
}

export function parse(src) {
  const s = strip(src);
  const fs = find(
    s,
    /@fragment\s+fn\s+fs\s*\(\s*@builtin\(position\)\s*fc\s*:\s*vec4f\s*\)\s*->\s*@location\(0\)\s*vec4f\s*\{/,
    'fs',
  );
  const head = s.slice(0, fs.at);
  const loop = find(s, /for\s*\(\s*var\s+i\s*=\s*0\s*;\s*i\s*<\s*\d+\s*;\s*i\+\+\s*\)\s*\{/, 'loop', fs.end);
  const loopEnd = close(s, loop.end - 1);
  const pre = s.slice(fs.end, loop.at),
    body = s.slice(loop.end, loopEnd),
    post = s.slice(loopEnd + 1);
  const vel = find(body, /let\s+v\s*=\s*textureSampleLevel\(tv[^;]*;/, 'velocity');
  const decl = find(body, /var\s+sig\s*=[^]*?var\s+low\s*=[^;]*;/, 'step terms', vel.end);
  const hot = find(body, /if\s*\(\s*hot\s*\)\s*\{/, 'flame block', decl.end),
    hotEnd = close(body, hot.end - 1);
  const vap = find(
    body,
    /if\s*\(\s*oc\.z\s*>\s*([\d.]+)\s*&&\s*hot\s*&&\s*\(i\s*&\s*1\)\s*==\s*1\s*\)\s*\{\s*sig\s*=\s*psig;\s*sca\s*=\s*psca;\s*\}\s*else\s+if\s*\(\s*oc\.z\s*>\s*([\d.]+)\s*\)\s*\{/,
    'vapour block',
    hotEnd,
  );
  const vapEnd = close(body, vap.end - 1);
  const steps = body.slice(0, vel.at),
    between = body.slice(hotEnd + 1, vap.at),
    tail = body.slice(vapEnd + 1);
  const flame = body.slice(hot.end, hotEnd),
    vapour = body.slice(vap.end, vapEnd);
  if (body.slice(vel.end, decl.at).trim() || body.slice(decl.end, hot.at).trim())
    fail('unexpected code before the flame block');
  if (between.replace(/var\s+sst\s*=\s*st\s*;/, '').trim()) fail('unexpected code between the blocks');
  if (/\b(break|continue|return|discard)\b/.test(flame + vapour + tail)) fail('control flow in a block');
  if (/\b(return|discard)\b/.test(pre.replace(/if\s*\(\s*t1\s*<=\s*t0\s*\)\s*\{\s*discard;\s*\}/, '')))
    fail('early exit before the loop');
  for (const n of ['sig', 'sca', 'L', 'T']) if (has(flame, n)) fail('flame reads ' + n);
  for (const n of ['fem', 'fsig', 'low', 'L', 'T', 'fe', 'fT']) if (has(vapour, n)) fail('vapour reads ' + n);
  for (const n of ['L', 'T', 'Lf', 'Tf'])
    if (has(steps, n) && !(n === 'T' && !has(steps.replace(/T\s*<\s*[\d.]+/, ''), 'T'))) fail('steps read ' + n);
  const acc = find(
    tail,
    /(psig\s*=\s*sig;\s*psca\s*=\s*sca;)?\s*let\s+tr\s*=\s*exp\(-sig\s*\*\s*sst\);\s*let\s+w\s*=[^;]*;\s*L\s*\+=\s*T\s*\*\s*sca\s*\*\s*sig\s*\*\s*w;/,
    'accumulation',
  );
  if (tail.slice(0, acc.at).trim()) fail('unexpected code before the accumulation');
  const fb = find(tail, /if\s*\(\s*fem\s*>\s*0\.0\s*\|\|\s*fsig\s*>\s*0\.0\s*\)\s*\{/, 'flame sum', acc.end),
    fbEnd = close(tail, fb.end - 1);
  if (tail.slice(acc.end, fb.at).trim()) fail('unexpected code in the step');
  const fsum = tail.slice(fb.end, fbEnd),
    rest = tail.slice(fbEnd + 1);
  if (!/^\s*T\s*\*=\s*tr;\s*t\s*\+=\s*st;\s*$/.test(rest)) fail('unexpected end of the step');
  if (/(?<![.\w$])(L|T)\s*[-+*/]?=[^=]/.test(fsum)) fail('flame sum writes vapour');
  if (has(fsum, 'sig') || has(fsum, 'sca') || has(fsum, 'tr') || has(fsum, 'w')) fail('flame sum reads vapour');
  const ftr = find(fsum, /let\s+ftr\s*=\s*exp\(-fsig\s*\*\s*st\);/, 'ftr');
  find(fsum, /fT\s*\*=\s*ftr;/, 'fT');
  const gate = find(flame, /if\s*\(\s*dens\s*>\s*([\d.e-]+)\s*\)\s*\{/, 'density gate'),
    gateEnd = close(flame, gate.end - 1);
  const fsig = find(flame.slice(gate.end, gateEnd), /fsig\s*=\s*dens\s*\*\s*([^;]+);/, 'fsig');
  let proxy = null;
  if (!flame.slice(gateEnd + 1).trim() && !/[A-Za-z]/.test(fsig.m[1].replace(/\$\w+/g, ''))) {
    proxy =
      flame
        .slice(0, gate.at)
        .replace(/\bflown\(/g, 'fzFlown(')
        .replace(/textureSampleLevel\(\s*nzT\s*,/g, 'fzNoise(') +
      `if (dens > ${gate.m[1]}) { fsig = dens * ${fsig.m[1]}; }`;
  }
  let cut = null;
  const d0 = /let\s+d0\s*=\s*vec2f\(s\.y\s*\*\s*s\.y,\s*s\.z\s*\*\s*s\.z\)\s*\*\s*([\d.]+);/.exec(vapour);
  const dd = /var\s+dd\s*=\s*pow\(max\(d0\s*-\s*(\$\w+),\s*vec2f\(0\)\)/.exec(vapour);
  if (d0 && dd) {
    const after = vapour.slice(dd.index + dd[0].length);
    const adds = [...after.matchAll(/(?<![.\w$])dd(\.[xy])?\s*(\+?=)(?!=)\s*([^;]*);/g)].filter(
      (m) => m[2] === '+=' || !new RegExp(String.raw`dd${m[1] ? '\\' + m[1] : ''}\b`).test(m[3]),
    );
    if (!adds.length) cut = `sqrt(max(${dd[1]}, 0.0) / ${d0[1]})`;
  }
  const ladle =
    has(vapour, 'keepL') &&
    /let\s+e2\s*=\s*dd\s*\*\s*keepL\s*\*/.test(vapour) &&
    (vapour.match(/(?<![.\w$])keepL\b/g) || []).length === 1;
  return {
    head,
    sig: fs.m[0],
    pre,
    loop: loop.m[0],
    steps,
    vel: vel.m[0],
    decl: decl.m[0],
    flame,
    vapour,
    vthr: vap.m[2],
    vthr1: vap.m[1],
    between,
    acc: acc.m[0],
    fsum,
    ftr: ftr.m[0],
    post,
    proxy,
    cut,
    ladle,
  };
}

export function shaders(P, C) {
  const N = C.slices;
  const geo = `
@group(1) @binding(0) var<uniform> fzU: array<vec4f, 2>; //
const FZ_N = ${N};
fn fzRange() -> vec2f { let c = ORG + SIZE * 0.5 - u.eye.xyz; let zc = dot(c, u.f.xyz); let e = dot(abs(u.f.xyz), SIZE * 0.5); let a = max(zc - e, 0.0); return vec2f(a, max(zc + e - a, 0.01) / f32(FZ_N - 1)); }
`;
  let pre = swap(
    P.pre,
    /let\s+z\s*=\s*depthAt\(vec2i\(fc\.xy\)\);/,
    `var z = 1e9;
  for (var fzY = 0; fzY < 4; fzY++) { for (var fzX = 0; fzX < 4; fzX++) { z = min(z, depthAt(clamp(vec2i(floor(fc.xy + (vec2f(f32(fzX), f32(fzY)) - 1.5) * 0.5 * fzU[1].z)), vec2i(0), vec2i(u.lo.xy) - 1))); } }`,
    'depth',
  );
  pre = swap(pre, /if\s*\(\s*t1\s*<=\s*t0\s*\)\s*\{\s*discard;\s*\}/, 'if (t1 > t0) {', 'discard');
  let vapour = P.vapour;
  if (P.ladle) vapour = vapour.replace(/let\s+e2\s*=\s*dd\s*\*\s*keepL\s*\*/, 'let e2 = dd *');
  const thr = C.cull && P.cut ? 'fzThr' : P.vthr,
    thr1 = C.cull && P.cut ? 'fzThr' : P.vthr1;
  const proxy = C.proxy === 0 || !P.proxy ? `${P.vel} ${P.flame}` : `let v = vec3f(0); ${P.proxy}`;
  const vpass =
    P.head +
    geo +
    `@group(1) @binding(1) var fzOut: texture_storage_3d<rgba16float, write>;
fn fzFlown(p: vec3f, v: vec3f, sc: vec3f, per: f32) -> vec4f { return vec4f(0); }
fn fzNoise(s: sampler, c: vec3f, l: f32) -> vec4f { return vec4f(0.5); }
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) fzG: vec3u) {
  let fzB = vec2i(fzG.xy) + vec2i(fzU[0].zw); if (any(fzB >= vec2i(fzU[1].xy))) { return; }
  let fzR = fzRange(); var fzK = 0; var fzAcc = vec4f(0, 0, 0, 1);
  let fc = vec4f((vec2f(fzB) + 0.5) * fzU[1].z, 0, 1);
  ${C.cull && P.cut ? `let fzThr = max(${P.vthr}, ${P.cut});` : ''}
  ${pre}
  let fzCf = dot(dir, u.f.xyz);
  ${P.loop}
    let fzZ = (t * fzCf - fzR.x) / fzR.y;
    for (var fzJ = 0; fzJ < FZ_N; fzJ++) {
      if (fzK >= FZ_N || f32(fzK) > fzZ) { break; }
      textureStore(fzOut, vec3i(fzB, fzK), vec4f(L, T)); fzK++;
    }
    ${P.steps}
    ${P.decl}
    if (hot) { ${proxy} }
    ${P.between}
    if (oc.z > ${thr1} && hot && (i & 1) == 1) { sig = psig; sca = psca; } else if (oc.z > ${thr}) { ${P.vel} ${vapour} }
    ${P.acc}
    if (fsig > 0.0) { ${P.ftr} fT *= ftr; }
    T *= tr; t += st;
}
  fzAcc = vec4f(L, T);
}
  for (var fzJ = 0; fzJ < FZ_N; fzJ++) {
    if (fzK >= FZ_N) { break; }
    textureStore(fzOut, vec3i(fzB, fzK), fzAcc); fzK++;
  }
}`;
  const read = 'let fzC = fzCum(t); L = fzC.rgb; T = fzC.a;';
  const mpass =
    P.head +
    geo +
    `@group(1) @binding(1) var fzP: texture_3d<f32>;
var<private> fzUv: vec2f; var<private> fzR: vec2f; var<private> fzCf: f32; var<private> fzK: f32;
fn fzCum(t: f32) -> vec4f { var c = textureSampleLevel(fzP, sm, vec3f(fzUv, ((t * fzCf - fzR.x) / fzR.y + 0.5) / f32(FZ_N)), 0.0);
  ${P.ladle ? 'if (fzK < 1.0) { let a = pow(max(c.a, 1e-4), fzK); c = vec4f(c.rgb * select(fzK, (1.0 - a) / (1.0 - c.a), c.a < 0.999), a); }' : ''}
  return c; }
` +
    P.sig +
    P.pre +
    `
  fzUv = fc.xy / fzU[1].z / fzU[0].xy; fzR = fzRange(); fzCf = dot(dir, u.f.xyz); fzK = ${P.ladle ? 'keepL' : '1.0'};
  if (u.env.x > 0.0) { ${P.loop} ${P.steps}
    ${P.decl}
    if (hot) { ${P.vel} ${P.flame} }
    if (fem > 0.0 || fsig > 0.0) { ${read} ${P.fsum} }
    t += st; } }
  { let fzC = fzCum(t1); L = fzC.rgb; T = fzC.a; if (hit) { Lf = min(Lf, L); Tf = max(Tf, T); } }
` +
    P.post;
  return { vpass, mpass };
}

function layout0(d, head) {
  const entries = [],
    vis = 2 | 4;
  let dep = -1;
  for (const m of head.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(<uniform>)?\s*\w+\s*:\s*([\w<>, ]+?)\s*;/g)) {
    const binding = +m[1],
      t = m[3].replace(/\s/g, '');
    if (m[2]) entries.push({ binding, visibility: vis, buffer: { type: 'uniform' } });
    else if (t === 'sampler') entries.push({ binding, visibility: vis, sampler: {} });
    else if (t === 'texture_3d<f32>') entries.push({ binding, visibility: vis, texture: { viewDimension: '3d' } });
    else if (t === 'texture_2d<f32>') entries.push({ binding, visibility: vis, texture: {} });
    else if (t === 'texture_depth_2d') {
      dep = binding;
      entries.push({ binding, visibility: vis, texture: { sampleType: 'depth' } });
    } else fail('binding ' + t);
  }
  if (/@group\([1-9]/.test(head)) fail('extra bind group');
  return { L: d.createBindGroupLayout({ entries }), n: entries.length, dep };
}

const isOff = (v) => v === 0 || v === false || v === '0';

export async function makeFast(X) {
  const { d, opts, look, src, mod, ubuf, UB, SLOTS } = X;
  const C = { ...FAST, ...(opts.fastCfg || {}) };
  const P = parse(src);
  let S = shaders(P, C);
  const L0 = layout0(d, P.head);
  const LC = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, buffer: { type: 'uniform' } },
      {
        binding: 1,
        visibility: 4,
        storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
      },
    ],
  });
  const LM = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: { type: 'uniform' } },
      { binding: 1, visibility: 2, texture: { viewDimension: '3d' } },
    ],
  });
  let mV;
  const mM = await mod(S.mpass, 'fast-march');
  try {
    mV = await mod(S.vpass, 'fast-vapour');
  } catch (e) {
    if (!P.proxy) throw e;
    P.proxy = null;
    S = shaders(P, C);
    mV = await mod(S.vpass, 'fast-vapour');
  }
  const [pV, pM] = await Promise.all([
    d.createComputePipelineAsync({
      label: 'fire-fast-vapour',
      layout: d.createPipelineLayout({ bindGroupLayouts: [L0.L, LC] }),
      compute: { module: mV, entryPoint: 'main' },
    }),
    d.createRenderPipelineAsync({
      label: 'fire-fast-march',
      layout: d.createPipelineLayout({ bindGroupLayouts: [L0.L, LM] }),
      vertex: { module: mM, entryPoint: 'vs' },
      fragment: { module: mM, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    }),
  ]);
  const BS = 256,
    bb = d.createBuffer({ size: SLOTS * BS, usage: 64 | 8 }),
    B8 = new Float32Array(8);
  const grp = (L, r) =>
    d.createBindGroup({ layout: L, entries: r.map((resource, binding) => ({ binding, resource })) });
  let g0 = [],
    g0dep = null,
    dead = false,
    cur = null,
    held = '';
  const tgts = [];
  const info = { on: 1, spacing: C.spacing, slices: C.slices, cull: !!(C.cull && P.cut), proxy: !!P.proxy };
  const target = (nx, ny) => {
    let T = tgts.find((q) => q.nx === nx && q.ny === ny);
    if (T) return T;
    if (tgts.length > 2) tgts.shift().t.destroy();
    const t = d.createTexture({ size: [nx, ny, C.slices], dimension: '3d', format: 'rgba16float', usage: 4 | 8 });
    tgts.push((T = { t, v: t.createView(), nx, ny, c: [], m: [] }));
    return T;
  };
  const mode = () => look.fast ?? opts.fast ?? 1;
  const api = {
    info,
    on: () => !dead && !isOff(mode()),
    div(stock, fixed) {
      return +mode() === 2 && !fixed && stock > 2 && api.on() ? 2 : stock;
    },
    prep(enc, slot, res, w, h, r, div = 2) {
      cur = null;
      if (!api.on() || res.length + 1 !== L0.n) return false;
      try {
        const lines = Math.min(w, h) * div;
        const tile = C.tile > 0 ? C.tile : Math.min(4, Math.max(1.5, (C.spacing * Math.max(1, lines / 720)) / div));
        const dep = res[L0.dep - 1];
        if (dep !== g0dep) {
          g0 = [];
          g0dep = dep;
        }
        const a = g0[slot] || (g0[slot] = grp(L0.L, [{ buffer: ubuf, offset: slot * UB, size: UB }, ...res]));
        const T = target(Math.ceil(w / tile), Math.ceil(h / tile)),
          ub = { buffer: bb, offset: slot * BS, size: 32 };
        const x0 = Math.max(0, Math.floor(r[0] / tile) - 1),
          y0 = Math.max(0, Math.floor(r[1] / tile) - 1);
        const x1 = Math.min(T.nx, Math.ceil(r[2] / tile) + 1),
          y1 = Math.min(T.ny, Math.ceil(r[3] / tile) + 1);
        if (x1 <= x0 || y1 <= y0) return false;
        B8.set([T.nx, T.ny, x0, y0, x1, y1, tile, 0]);
        d.queue.writeBuffer(bb, slot * BS, B8);
        const gc = T.c[slot] || (T.c[slot] = grp(LC, [ub, T.v])),
          gm = T.m[slot] || (T.m[slot] = grp(LM, [ub, T.v]));
        const ps = enc.beginComputePass();
        ps.setPipeline(pV);
        ps.setBindGroup(0, a);
        ps.setBindGroup(1, gc);
        ps.dispatchWorkgroups(Math.ceil((x1 - x0) / 8), Math.ceil((y1 - y0) / 8), 1);
        ps.end();
        cur = [a, gm];
        return true;
      } catch (e) {
        dead = true;
        info.error = String(e && e.message);
        console.warn('fire fast path off:', e);
        return false;
      }
    },
    unpack(pair, was) {
      const again = was === '' || pair !== held || !api.on();
      held = pair;
      return again;
    },
    bind(mp) {
      mp.setPipeline(pM);
      mp.setBindGroup(0, cur[0]);
      mp.setBindGroup(1, cur[1]);
      cur = null;
    },
    destroy() {
      dead = true;
      for (const T of tgts) T.t.destroy();
      tgts.length = 0;
      bb.destroy();
    },
  };
  return api;
}

export async function tryFast(X) {
  X.look.fast = X.opts.fast ?? X.look.fast ?? 1;
  try {
    return await makeFast(X);
  } catch (e) {
    console.warn('fire fast path skipped:', e && e.message);
    return null;
  }
}
