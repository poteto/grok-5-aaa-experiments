import { LODS } from './swardwgsl.js';

const PER = 32;
const CAP = 589824;

const MAT = 'let mat = (A.y >> 24u) & 15u;';
const KIND = 'let hero = R.j.y > 0.5; let mead = swIsM(ty); let mw = R.i.w;';
const TSTEM = 'let tstem = mead && !hero && (stem || root.y > 0.05);';
const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('sorted: missing ' + a);
  return s.replace(a, b);
};
const resub = (s, a, b) => {
  if (!a.test(s)) throw new Error('sorted: missing ' + a);
  return s.replace(a, b);
};

const LEAF = 'swIsM(ty) && R.j.y <= 0.5 && R.i.w > 0.0 && (mat == 11u || mat == 13u) && root.y < 0.05';
const leafOnly = (s) =>
  sub(
    sub(
      sub(s, MAT, 'let mat = select(11u, 13u, ((A.y >> 24u) & 15u) == 13u);'),
      KIND,
      'let hero = false; let mead = true; let mw = R.i.w;',
    ),
    TSTEM,
    'let tstem = false;',
  )
    .replace('if (mead && !hero && mw > 0.0) {', 'if (true) {')
    .replace('if (mw > 0.0) {', 'if (true) {');

function parse(src) {
  const v = /@vertex\s+fn\s+vs\s*\([^)]*\)[^)]*\)[^)]*\)\s*->\s*SV\s*\{/.exec(src);
  const m = /let K = swFibre\(base \+ ii, fi\);/.exec(src);
  const e = src.indexOf('let ev = saturate(');
  const i1 = src.indexOf('var t0 = f32(fv >> 1u) / segs;');
  const iF = src.indexOf('@fragment');
  if (!v || !m || e < m.index || i1 < e || iF < i1) throw new Error('sorted: sward shader not recognised');
  const look = src.slice(m.index + m[0].length, e),
    body = src.slice(e, iF);
  if (/(?<![\w.])(K|fi|ii|base)(?![\w])/.test(body.replace(/\/\/.*$/gm, '')))
    throw new Error('sorted: body reads the chunk');
  const iS = src.indexOf('struct SV');
  return {
    head: src.slice(0, iS) + src.slice(src.indexOf('\n', iS), v.index),
    full: src.slice(0, v.index),
    vs: v[0],
    look,
    pre: src.slice(e, i1),
    body,
    fs: src.slice(iF),
  };
}
const arr = (n, a) => `const ${n} = array<u32, ${a.length}>(${a.map((x) => x + 'u').join(', ')});`;

export async function createSorted(X) {
  const { dev, buf, raw, B, fb, recb, kb, lb, pipe, src, packed } = X;
  const quiet = (fn) => {
    dev.pushErrorScope('validation');
    try {
      return fn();
    } finally {
      dev.popErrorScope().catch(() => {});
    }
  };
  const group = (l, v) => quiet(() => X.group(l, v));
  const module = async (code, label) => {
    const m = quiet(() => dev.createShaderModule({ code, label }));
    const e = (await m.getCompilationInfo()).messages.filter((q) => q.type === 'error');
    if (e.length) throw new Error(label + ': ' + e[0].message);
    return m;
  };
  const layout = (ls) => quiet(() => dev.createPipelineLayout({ bindGroupLayouts: ls }));
  const S = parse(src),
    BK = packed.buckets,
    NB = BK.length;
  if (!NB || NB > 16) throw new Error('sorted: buckets');
  let k = 0;
  const kbase = LODS.map((l) => {
    const r = k;
    k += l[2];
    return r;
  });
  const idx = [],
    first = [],
    ni = [];
  BK.forEach(([l, skip], b) => {
    const segs = LODS[l][0],
      f0 = idx.length;
    first.push(f0);
    for (let f = 0; f < PER; f++)
      for (let s = skip; s < segs; s++) {
        const a = (b << 12) + (f << 4) + s * 2;
        idx.push(a, a + 1, a + 2);
        if (segs <= 2 || s < segs - 1) idx.push(a + 1, a + 3, a + 2);
      }
    ni.push(idx.length - f0);
  });
  const C =
    [
      arr(
        'Z_lod',
        BK.map((b) => b[0]),
      ),
      arr(
        'Z_ch',
        BK.map((b) => LODS[b[0]][1]),
      ),
      arr(
        'Z_kb',
        BK.map((b) => kbase[b[0]]),
      ),
      arr('Z_ni', ni),
      arr('Z_first', first),
    ].join('\n') + '\n';
  const segsOf = () =>
    `var segs = ${LODS[0][0]}.0; ${LODS.slice(1)
      .map((q, i) => `if (lod == ${i + 1}u) { segs = ${q[0]}.0; }`)
      .join(' ')}`;
  const strip = (s) => s.replace(/@group\(1\) @binding\(1\) var<storage, read> bK[^\n]*/, '');
  let nCached = X.cache ?? 1,
    setup = '',
    cached = '';
  if (nCached)
    try {
      const rest = S.body.slice(S.pre.length),
        cut = rest.indexOf('let b0 ='),
        u = rest.indexOf('let u = 1.0 - t;');
      if (cut < 0 || u < 0) throw new Error('sorted: geometry not recognised');
      let g = sub(rest.slice(0, cut), 'var t0 = f32(fv >> 1u) / segs;', 'var t0 = 0.0;');
      g = resub(g, /let side = [^;]*fv[^;]*;/, 'let side = 0.0;');
      if (/\bfv\b|return/.test(g.replace(/\/\/.*$/gm, ''))) throw new Error('sorted: geometry reads the vertex');
      setup = `if (zc == 0u) { ${segsOf()}\n${g}\n zG0 = bitcast<vec4u>(vec4f(foot, ev)); zG1 = bitcast<vec4u>(vec4f(p1, ry)); zG2 = bitcast<vec4u>(vec4f(p2, fr_)); zG3 = bitcast<vec4u>(vec4f(p3, rnd)); zG4 = bitcast<vec4u>(vec4f(n0, n1)); }`;
      let r = rest.slice(u);
      const only = (re, b, names) => {
        const m = re.exec(r);
        if (!m) throw new Error('sorted: missing ' + re);
        for (const w of m[0].replace(/\/\/.*$/gm, '').matchAll(/(?<![\w.])(\w+)(?:\.\w+)?\s*[-+*/]?=(?!=)/g))
          if (!names.includes(w[1])) throw new Error('sorted: unexpected ' + w[1]);
        r = r.replace(m[0], b);
      };
      only(/let gy = [^;]*;\s*let foot = [^;]*;/, 'let foot = zG0.xyz;', ['gy', 'foot']);
      only(/var fr_ = rnd;[\s\S]*?(?=let wl =)/, 'let fr_ = zG2.w;\n', ['fr_']);
      only(/var n0 = [\s\S]*?(?=let b0 =)/, 'let n0 = zG4.xy; let n1 = zG4.zw;\n', ['n0', 'n1', 'on', 'na', 'ns']);
      const tpart = rest.slice(0, rest.indexOf(';', rest.indexOf('let side =')) + 1);
      for (const w of tpart.matchAll(/(?:let|var)\s+(\w+)/g))
        if (!['t0', 't', 'pointed', 'side'].includes(w[1])) throw new Error('sorted: unexpected ' + w[1]);
      for (const l of [
        'let under = R.h.w >= 32.0;',
        'let hw_ = R.h.w - select(0.0, 32.0, under);',
        'let mg = floor(hw_ * 0.5) / 15.0;',
        'let flex = swU8(B.z >> 8u);',
        'let glume = mat == 8u || mat == 9u || mat == 12u;',
        'let isHead = mat == 2u || mat == 6u || glume;',
        'let stem = isHead || mat == 1u || mat == 10u;',
      ])
        sub(S.body, l, l);
      const matl = /let hw0 = [^;]*;/.exec(S.pre)[0];
      cached = `${[0, 1, 2, 3, 4].map((q) => `let zG${q} = bitcast<vec4f>(zL[zat * 6u + ${q + 1}u]);`).join(' ')}
  let ev = zG0.w; let A = swF[id * 2u]; let B = swF[id * 2u + 1u];
  let ty = u32(R.g.z); let T0 = swTy(ty, 0u); let T1 = swTy(ty, 1u);
  let under = R.h.w >= 32.0; let hw_ = R.h.w - select(0.0, 32.0, under); let mg = floor(hw_ * 0.5) / 15.0;
  let rnd = zG3.w; ${matl} ${MAT}
  let glume = false; let isHead = false; let stem = false;
  ${KIND} ${TSTEM}
  ${tpart}
  let p1 = zG1.xyz; let p2 = zG2.xyz; let p3 = zG3.xyz; let flex = swU8(B.z >> 8u); let ry = zG1.w;
  ${r}`;
    } catch (e) {
      console.warn(String(e));
      nCached = 0;
      setup = '';
    }
  const W = nCached ? 6 : 1;
  const dcode = (c) => {
    const code =
      strip(S.full) +
      C +
      /*wgsl*/ `
@group(1) @binding(26) var<storage, read> zL: array<vec4u>;
@group(1) @binding(27) var<storage, read> zA: array<u32>;
${S.vs}
  var none: SV; none.pos = vec4f(0.0, 0.0, -2.0, 1.0);
  let zb = vi >> 12u; let lod = Z_lod[zb]; let fv = vi & 15u; let zf = ii * ${PER}u + ((vi >> 4u) & 255u);
  ${segsOf()}
  if (zf >= zA[${c * 16}u + zb]) { return none; }
  let zat = ${c ? 'zA[48u + zb] + zA[32u + zb] * Z_ch[zb] - 1u - zf' : 'zA[48u + zb] + zf'}; let Z = zL[zat * ${W}u];
  let R = swC[Z.x]; let id = Z.y; let rank = bitcast<f32>(Z.z);
  ${!c && nCached ? cached : S.body}${S.fs}`;
    return c ? code : leafOnly(code);
  };
  const ccode =
    strip(S.head) +
    C +
    /*wgsl*/ `
@group(1) @binding(26) var<storage, read_write> zL: array<vec4u>;
@group(1) @binding(27) var<storage, read_write> zA: array<atomic<u32>>;
${nCached ? [0, 1, 2, 3, 4].map((q) => `var<private> zG${q}: vec4u;`).join('\n') : ''}
var<private> zKind: u32; var<private> zOut: vec4u;
var<workgroup> zSum: array<atomic<u32>, 3>; var<workgroup> zAt: array<u32, 2>; var<workgroup> zFirst: array<u32, 16>;
fn zSort(lod: u32, base: u32, ii: u32, fi: u32) {
  let K = swFibre(base + ii, fi);
  ${(S.look + S.pre).replace(/return none;/g, 'return;')}
  let zc = select(1u, 0u, ${LEAF});
  zKind = zc; zOut = vec4u(K.x, id, bitcast<u32>(rank), 0u);
  ${setup}
}
@compute @workgroup_size(64) fn zMain(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let w = wg.x + wg.y * 1024u;
  if (li < ${NB}u) { zFirst[li] = atomicLoad(&zA[64u + li]); }
  workgroupBarrier();
  var b = 0u; var w0 = 0u;
  for (var i = 1u; i < ${NB}u; i++) { let s = zFirst[i]; if (w >= s) { b = i; w0 = s; } }
  let g = (w - w0) * 64u + li; let ch = Z_ch[b]; let ii = g / ch; let nk = atomicLoad(&zA[32u + b]);
  zKind = 2u;
  if (ii < nk) { zSort(Z_lod[b], Z_kb[b], ii, (b + 1u) * 64u + g % ch); }
  let mine = atomicAdd(&zSum[zKind], 1u);
  workgroupBarrier();
  if (li < 2u) { let s = atomicLoad(&zSum[li]); if (s > 0u) { zAt[li] = atomicAdd(&zA[li * 16u + b], s); } }
  workgroupBarrier();
  if (zKind > 1u) { return; }
  let zs = zAt[zKind] + mine; let s0 = atomicLoad(&zA[48u + b]);
  let zat = select(s0 + zs, s0 + nk * ch - 1u - zs, zKind == 1u) * ${W}u;
  zL[zat] = zOut;
  ${nCached ? `if (zKind == 0u) { ${[0, 1, 2, 3, 4].map((q) => `zL[zat + ${q + 1}u] = zG${q};`).join(' ')} }` : ''}
}`;
  const scode =
    C +
    /*wgsl*/ `
@group(0) @binding(0) var<storage, read> zI: array<u32>;
@group(0) @binding(1) var<storage, read_write> zA: array<u32>;
@compute @workgroup_size(1) fn zSetup() {
  var w = 0u; var s = 0u;
  for (var b = 0u; b < ${NB}u; b++) {
    let n = zI[b * 5u + 1u];
    zA[b] = 0u; zA[16u + b] = 0u; zA[32u + b] = n; zA[48u + b] = s; zA[64u + b] = w;
    s += n * Z_ch[b]; w += (n * Z_ch[b] + 63u) / 64u;
  }
  let over = s > ${CAP}u; zA[83] = u32(over); if (over) { w = 0u; }
  zA[80] = min(w, 1024u); zA[81] = (w + 1023u) / 1024u; zA[82] = 1u;
}
@compute @workgroup_size(${NB}) fn zFinish(@builtin(global_invocation_id) id: vec3u) {
  let b = id.x; let over = zA[83] != 0u;
  for (var c = 0u; c < 2u; c++) { let o = 96u + c * 80u + b * 5u;
    zA[o] = Z_ni[b]; zA[o + 1u] = (zA[c * 16u + b] + ${PER - 1}u) / ${PER}u; zA[o + 2u] = Z_first[b]; zA[o + 3u] = 0u;
    zA[o + 4u] = 0u;
  }
  for (var i = 0u; i < 5u; i++) { zA[256u + b * 5u + i] = zI[b * 5u + i]; }
  if (!over) { zA[257u + b * 5u] = 0u; }
}`;
  const AB = 1408;
  const lbz = raw(CAP * W * 16, 128),
    za = raw(AB, 128 | 4),
    ia = raw(AB, 256 | 8);
  const ins = [
    ...B.filter((b) => b[0] !== 1),
    [22, 'read-only-storage', fb],
    [23, 'read-only-storage', recb],
    [25, 'read-only-storage', lb],
  ];
  const cg = group([...ins, [24, 'read-only-storage', kb], [26, 'storage', lbz], [27, 'storage', za]], 4);
  const dg = group([...ins, [26, 'read-only-storage', lbz], [27, 'read-only-storage', za]], 1);
  const sg = group(
    [
      [0, 'read-only-storage', packed.args],
      [1, 'storage', za],
    ],
    4,
  );
  const codes = [dcode(0), dcode(1)];
  const [mod, cmod] = await Promise.all([module(scode, 'zSetup'), module(X.common + '\n' + ccode, 'zMain')]);
  const lay = layout([sg.bindGroupLayout]);
  const mk = (e) => dev.createComputePipelineAsync({ layout: lay, compute: { module: mod, entryPoint: e } });
  const [pm, ps, pf, ...rp] = await Promise.all([
    dev.createComputePipelineAsync({
      layout: layout([X.frameBGL, cg.bindGroupLayout]),
      compute: { module: cmod, entryPoint: 'zMain' },
    }),
    mk('zSetup'),
    mk('zFinish'),
    ...codes.map((c) => pipe(c, dg)),
  ]);
  const ib = buf(new Uint32Array(idx), 16);
  return {
    mb: +((CAP * W * 16) / 1048576).toFixed(1),
    za,
    run(enc, frameBG) {
      let p = enc.beginComputePass({ label: 'sward-sort' });
      p.setPipeline(ps);
      p.setBindGroup(0, sg.bindGroup);
      p.dispatchWorkgroups(1);
      p.end();
      enc.copyBufferToBuffer(za, 320, ia, 320, 12);
      p = enc.beginComputePass({ label: 'sward-sort' });
      p.setPipeline(pm);
      p.setBindGroup(0, frameBG);
      p.setBindGroup(1, cg.bindGroup);
      p.dispatchWorkgroupsIndirect(ia, 320);
      p.setPipeline(pf);
      p.setBindGroup(0, sg.bindGroup);
      p.dispatchWorkgroups(1);
      p.end();
      enc.copyBufferToBuffer(za, 384, ia, 384, AB - 384);
    },
    draw(pass, usual, usualBG) {
      pass.setIndexBuffer(ib, 'uint32');
      pass.setBindGroup(1, dg.bindGroup);
      for (let c = 0; c < 2; c++) {
        pass.setPipeline(rp[c]);
        for (let b = 0; b < NB; b++) pass.drawIndexedIndirect(ia, (96 + c * 80 + b * 5) * 4);
      }
      pass.setPipeline(usual);
      pass.setBindGroup(1, usualBG);
      pass.setIndexBuffer(packed.index, 'uint32');
      for (let b = 0; b < NB; b++) pass.drawIndexedIndirect(ia, (256 + b * 5) * 4);
    },
  };
}

export function attachSorted(env, X, h, V) {
  const { P, params } = X;
  params.fibsort = P('fibsort', 1);
  if (params.fibsort < 0 || !V || !V.packed || !X.C.vout || !env.makePipeline || !h.bindGroups) return null;
  const lim = X.dev.limits,
    need = 8 + (String(env.commonWGSL).match(/var\s*<\s*storage/g) || []).length;
  if (
    need > lim.maxStorageBuffersPerShaderStage ||
    (lim.maxStorageBuffersInVertexStage !== undefined && need - 1 > lim.maxStorageBuffersInVertexStage)
  )
    return null;
  const t0 = performance.now(),
    draw0 = h.draw,
    made = [];
  let Z = null,
    on = false,
    ms = 0;
  const raw = (n, u) => {
    const b = X.raw(n, u);
    made.push(b);
    return b;
  };
  const ready = createSorted({
    ...X,
    raw,
    common: env.commonWGSL,
    frameBGL: env.frameBGL,
    packed: V.packed,
    src: h.code,
    cache: P('fibcache', 1) ? 1 : 0,
    pipe: async (code, grp) =>
      (await env.makePipeline({ label: 'blades-sward', code, layouts: [grp.bindGroupLayout] })).pipeline,
  }).then(
    (z) => {
      Z = z;
      ms = Math.round(performance.now() - t0);
    },
    (e) => {
      console.warn('sorted: off, ' + e.message);
      for (const b of made) b.destroy();
    },
  );
  h.draw = (pass, ...a) => {
    if (on && !params.nosward) Z.draw(pass, h.pipeline, h.bindGroups[0]);
    else draw0(pass, ...a);
  };
  return {
    ready,
    wrap(prepare) {
      return (enc) => {
        prepare(enc);
        on = !!Z && params.fibsort > 0 && !params.nosward && !!V.active && !h.debugPipe && !!h.pipeline;
        if (on) Z.run(enc, env.frameBG);
      };
    },
    info: () => Z && { mb: Z.mb, ms, on },
  };
}
