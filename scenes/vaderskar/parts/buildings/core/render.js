import { COMMON, SURF } from './shader.js';
import { LIGHT, CLOTH } from './light.js';
import { BOARDS } from './boards-shader.js';
import { CHAPEL } from './chapel-shader.js';
import { MARINE } from './marine-shader.js';
import { VLAYOUT } from './bake.js';
import { bakeTextures } from './tex.js';
import { fitFine } from './world.js';
import { norm, toCol } from './geo.js';
import { loadSurf, HOST_STUB } from './surf.js';
import { houseCuts, SLOTS } from './hooks.js';
import { splitRanges, findFn } from './split.js';
import { specialize, specializeCut } from './specialize.js';

export const DEFAULT_FS = `
@fragment fn fs(i: BV, @builtin(front_facing) ff: bool) -> @location(0) vec4f { let c = bSurface(i, ff); return vec4f(hFog(c.rgb, i.w), 1.0); }`;
export const DEFAULT_CFS = `
@fragment fn fs(i: COut) -> @location(0) vec4f { return vec4f(hFog(bCloth(i), i.w), 1.0); }`;
const BOTH = 'const VIL = true;\nconst VILONLY = false;\n' + BOARDS + CHAPEL + MARINE;
const HEAD = 'diagnostic(off, derivative_uniformity);\n';
const SLOTK = Object.fromEntries(SLOTS.map((s) => [s.name, s.knob]));

const FINE = `
@group(0) @binding(0) var<storage, read> fO: array<vec4f>;
@vertex fn vs(@location(0) p: vec3f, @location(6) id: vec2u) -> @builtin(position) vec4f {
  let b = id.y * 16u; let q = vec4f(p, 1.0);
  let c = vec3f(dot(fO[b + 5u], q), dot(fO[b + 6u], q), dot(fO[b + 7u], q));
  return vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, c.z, 1.0);
}`;

const stripVilOff = (src) =>
  src
    .replace(/\n\s*if \(VIL && gKind == 1u && gP\.misc\.x > 0\.0\) \{ return vBoards\(o\); \}/g, '')
    .replace(/\n\s*if \(VIL && gVil(?: && !deck)?\) \{ s = vFinish\([^\n]*\); \}/g, '')
    .replace(/\n\s*if \(VIL && gOld > 0\.0 && !vOn\) \{ s = vDeckWeather\([^\n]*\); \}/g, '')
    .replace(
      /\n\s*if \(VIL && mat == 4u && \(\(gKind == 3u && gP\.misc\.z > 0\.5\) \|\| \(gKind == 0u && gPar > 0\.5\)\)\) \{ return bClay\(c0\); \}/g,
      '',
    )
    .replace(
      /\n\s*if \(VIL && gOld > 0\.0 && \(gKind == 4u \|\| gKind == 5u\) && gPar < 0\.5\) \{ return vSheet\(c0\); \}/g,
      '',
    );
const stripVilOnly = (src) =>
  src
    .replace(/\n\s*if \(!VILONLY && gPar > 0\.5 && !plaster\) \{ return bSeaConcrete\(c0\); \}/g, '')
    .replace(/\n\s*if \(bIsChapel\(\)\) \{ return bChapel\(c, mat\); \}/g, '')
    .replace(/\n\s*if \(bIsMarine\(\)\) \{ return bMarine\(c, mat\); \}/g, '');
function slim(src) {
  const a = src.indexOf('fn xOld('),
    b = src.indexOf('fn bEval(');
  return (
    src.slice(0, a) +
    `fn xOld(c: vec3f, mat: u32) -> BS {
  var s = bOther(c, mat);
  if (bIsMarine() && gAux < 0.19 && mat != 15u && mat != 13u && mat != 14u) { s = bMarineWet(s, 1.0); }
  return s;
}
` +
    src.slice(b)
  );
}

function trim(src, G) {
  if (G.old === 'all') return src;
  if (!G.old) return src.replace('if (!gTaken) { s = xOld(c, mat); }', '');
  const F = findFn(src, 'xOld'),
    body = src.slice(F.start, F.end);
  let t = body.replace(/\n\s*case (\d)u: \{ s = [^\n]*/g, (l, k) => (G.old.has(+k) ? l : ''));
  if (!G.old.has(9)) t = t.replace('default: { s = bOther(c, mat); }', 'default: {}');
  return src.slice(0, F.start) + t + src.slice(F.end);
}

function direct(src) {
  return src
    .replace('var<private> gO: BO;', '')
    .replace('gO = bO[i.id.z];', '')
    .replace(/(?<![\w.])gO\b/g, 'bO[gOid]');
}
const canDirect = (src) =>
  !/(?<![\w.])gO(\s*\.\s*\w+)*\s*([-+*/%&|^]|<<|>>)?=(?!=)|(?<!&)&\s*gO\b|(?<![\w.])gOid\s*=(?!=)/.test(
    src.replace('gO = bO[i.id.z];', '').replace('gOid = i.id.z;', ''),
  );

export async function shaderModule(dev, code, label) {
  const m = dev.createShaderModule({ code, label });
  const info = await m.getCompilationInfo();
  const errs = info.messages.filter((x) => x.type === 'error');
  if (errs.length) {
    const L = code.split('\n');
    throw new Error(
      label +
        ': ' +
        errs
          .slice(0, 6)
          .map((e) => `${e.lineNum}: ${e.message} | ${L[e.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return m;
}

export async function createRenderer(dev, B, host, o = {}) {
  const t0 = performance.now();
  const tex = o.tex || bakeTextures(dev);
  const core = (pipe) =>
    COMMON +
    (pipe === 'houses'
      ? stripVilOnly(SURF) +
        'const VIL = true;\nconst VILONLY = true;\n' +
        BOARDS +
        CHAPEL +
        MARINE +
        stripVilOnly(LIGHT)
      : pipe === 'other'
        ? stripVilOff(SURF) + 'const VIL = false;\nconst VILONLY = false;\n' + BOARDS + CHAPEL + MARINE + LIGHT
        : SURF + BOTH + LIGHT);
  const cutPipe = houseCuts() ? 'cut' : 'other';
  const pipes = host.external ? [...new Set([...(host.pipes || ['houses', 'other']), cutPipe])] : ['both'];
  const texRoom = dev.limits.maxSampledTexturesPerShaderStage - 4 - (host.textures ?? 1);
  const X = await loadSurf(dev, B, {
    ctx: o.ctx,
    warn: o.warn,
    warm: o.warm,
    options: o.surf,
    pipes,
    texRoom,
    shared: !host.external,
    check: o.check === false ? null : core,
    checkCloth: COMMON + CLOTH,
  });
  const xh = host.external || (host.wgsl && host.wgsl.includes('fn hView')) ? '' : HOST_STUB;
  const grp = host.group ?? 1;
  const G = (s) => (grp === 1 ? s : s.replaceAll('@group(1)', `@group(${grp})`));
  const BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const buf = (data, usage, label) => {
    const n = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
    const b = dev.createBuffer({ size: n, usage: usage | BU.COPY_DST, label });
    dev.queue.writeBuffer(
      b,
      0,
      data instanceof ArrayBuffer ? data : data.buffer,
      data.byteOffset || 0,
      data.byteLength,
    );
    return b;
  };
  let split = null,
    splitMs = 0;
  if (o.split && host.external && pipes[0] === 'houses') {
    const t1 = performance.now();
    try {
      split = splitRanges(
        B,
        [
          { pipe: 'houses', one: true },
          { pipe: 'other', one: false },
        ].map((s) => ({ ...s, mods: X.mods(s.pipe), core: core(s.pipe) })),
        o.split,
      );
    } catch (err) {
      split = null;
      for (const b of B.objs)
        for (const r of b.ranges) {
          delete r.parts;
          if (r.open) delete r.open.parts;
        }
      o.warn && o.warn('split: ' + ((err && err.stack) || err));
    }
    splitMs = Math.round(performance.now() - t1);
  }
  const vb = buf(B.vb, BU.VERTEX, 'bld.vb'),
    ib = buf(B.ib, BU.INDEX, 'bld.ib');
  const pb = buf(B.pb, BU.STORAGE, 'bld.panels'),
    ob = buf(B.obuf, BU.STORAGE, 'bld.objs');
  const ub = dev.createBuffer({ size: 240, usage: BU.UNIFORM | BU.COPY_DST, label: 'bld.u' });
  const A = B.atlas;
  let atl = dev.createTexture({
    size: [A.size, A.size],
    format: 'rgba8unorm',
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
    label: 'bld.atlas',
  });
  dev.queue.writeTexture({ texture: atl }, A.data, { bytesPerRow: A.size * 4 }, [A.size, A.size]);
  const vol = dev.createTexture({
    size: B.vol.dim,
    dimension: '3d',
    format: 'r8unorm',
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
    label: 'bld.vol',
  });
  dev.queue.writeTexture(
    { texture: vol },
    B.vol.data,
    { bytesPerRow: B.vol.dim[0], rowsPerImage: B.vol.dim[1] },
    B.vol.dim,
  );
  if (dev.vkBC7) atl = await dev.vkBC7(atl, 1);
  const shN = B.shSize || 4;
  const sh = dev.createTexture({
    size: [shN, shN],
    format: 'depth32float',
    usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT,
    label: 'bld.fine',
  });
  const shV = sh.createView();
  const K = {
    albedo: 1,
    ambient: 1,
    ao: 1,
    age: 1,
    glass: 1,
    wall: 1,
    roof: 1,
    sat: 1,
    rough: 1,
    tint: [1, 1, 1],
    interior: 1,
    debug: 0,
    lodScale: 1,
    lod0: 28,
    lod1: 90,
    forceLod: -1,
    ...(o.knobs || {}),
  };
  const U = new Float32Array(60),
    vdim = B.vol.dim.slice();
  U.set(X.knobs, 28);
  for (const [n, v] of Object.entries(K.x || {})) {
    const at = SLOTK[n];
    if (at !== undefined) U.set(v.slice(0, 4), 28 + at * 4);
  }
  const writeU = () => {
    U.set([
      K.albedo,
      K.ambient,
      K.ao,
      K.age,
      K.glass,
      K.wall,
      K.roof,
      K.sat,
      K.rough,
      ...K.tint,
      K.debug,
      ...(K.roofTint || [1, 1, 1]),
      ...vdim,
      K.off || 0,
      1 / shN,
      1.5,
      B.shSize ? 1 : 0,
      K.interior,
    ]);
    dev.queue.writeBuffer(ub, 0, U);
  };
  writeU();
  const deep = {};
  let cutLean = null,
    deepMs = 0;
  if (split && o.split.deep) {
    const t2 = performance.now(),
      env = { pb: B.pb, ob: B.obuf, bx: X.table, U };
    for (const S of split) {
      if (S.why) continue;
      const C = core(S.pipe);
      deep[S.pipe] = specialize(
        B,
        S,
        (q) => trim(C, q) + X.part(S.pipe, { ...q, only: q.name !== 'shared' && !q.onlyGlass }),
        env,
        { warn: o.warn },
      ).map((q) => ({ ...q, code: xh + G(q.code) }));
    }
    if (B.objs.some((b) => b.ranges.some((r) => r.solid < r.count)))
      try {
        cutLean = specializeCut(B, slim(core(cutPipe === 'cut' ? 'both' : cutPipe)) + X.code(cutPipe, true), env);
      } catch (e) {
        o.warn && o.warn('specialize cut: ' + e.message);
      }
    deepMs = Math.round(performance.now() - t2);
  }
  const cloths = B.cloths || [];
  let cn = 0,
    ci = 0;
  for (const c of cloths) {
    c.at = cn;
    c.iat = ci;
    cn += c.nu * c.nv;
    ci += (c.nu - 1) * (c.nv - 1) * 6;
    c.tmp = new Float32Array(c.nu * c.nv * 3);
  }
  const CS = 12;
  const cdata = new Float32Array(Math.max(cn, 1) * CS),
    cu32 = new Uint32Array(cdata.buffer);
  const cinfo = new Float32Array(Math.max(cloths.length, 1) * 12);
  let cvb = null,
    cib = null;
  if (cloths.length) {
    const idx = new Uint32Array(ci);
    cloths.forEach((c, n) => {
      const pat = { flag: 0, pennant: 1, plain: 2, stripe: 3 }[c.pattern || 'flag'] ?? 2;
      cinfo.set(
        [
          ...toCol(c.col || [0.0, 0.13, 0.38]),
          pat,
          ...toCol(c.col2 || [0.85, 0.55, 0.02]),
          0,
          c.len || 1.6,
          c.hgt || 1.0,
          (n * 0.37) % 1,
          c.trans ?? 0.6,
        ],
        n * 12,
      );
      for (let j = 0; j < c.nv; j++)
        for (let i = 0; i < c.nu; i++) {
          const k = (c.at + j * c.nu + i) * CS;
          cdata[k + 9] = i / (c.nu - 1);
          cdata[k + 10] = j / (c.nv - 1);
          cu32[k + 11] = n;
        }
      let q = c.iat;
      for (let j = 0; j < c.nv - 1; j++)
        for (let i = 0; i < c.nu - 1; i++) {
          const a = c.at + j * c.nu + i;
          idx.set([a, a + c.nu, a + 1, a + 1, a + c.nu, a + c.nu + 1], q);
          q += 6;
        }
    });
    cvb = dev.createBuffer({ size: cdata.byteLength, usage: BU.VERTEX | BU.COPY_DST, label: 'bld.cloth' });
    cib = buf(idx, BU.INDEX, 'bld.clothi');
  }
  const cb = buf(cinfo, BU.STORAGE, 'bld.clothinfo');
  let lastT = null;
  let lastP = null;
  function updateCloth(t, reset, prevT) {
    if (!cloths.length) return;
    if (prevT !== undefined) {
      if (t === lastT && prevT === lastP) return;
      lastP = prevT;
    } else if (t === lastT && !reset) return;
    const first = lastT === null || reset;
    lastT = t;
    for (const c of cloths) {
      const P = c.tmp,
        m = c.m,
        nu = c.nu,
        nv = c.nv;
      if (prevT !== undefined && prevT !== t) {
        c.sample(prevT, P);
        for (let k = 0; k < nu * nv; k++) {
          const x = P[k * 3],
            y = P[k * 3 + 1],
            z = P[k * 3 + 2],
            d = (c.at + k) * CS;
          cdata[d] = m[0] * x + m[4] * y + m[8] * z + m[12];
          cdata[d + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
          cdata[d + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
      }
      c.sample(t, P);
      for (let k = 0; k < nu * nv; k++) {
        const x = P[k * 3],
          y = P[k * 3 + 1],
          z = P[k * 3 + 2],
          d = (c.at + k) * CS;
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12],
          wy = m[1] * x + m[5] * y + m[9] * z + m[13],
          wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        const fz = prevT !== undefined ? prevT === t : first;
        cdata[d + 6] = fz ? wx : cdata[d];
        cdata[d + 7] = fz ? wy : cdata[d + 1];
        cdata[d + 8] = fz ? wz : cdata[d + 2];
        cdata[d] = wx;
        cdata[d + 1] = wy;
        cdata[d + 2] = wz;
      }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const at = (a, b) => (c.at + b * nu + a) * CS;
          const l = at(Math.max(i - 1, 0), j),
            r = at(Math.min(i + 1, nu - 1), j),
            u = at(i, Math.max(j - 1, 0)),
            w = at(i, Math.min(j + 1, nv - 1));
          const ax = cdata[r] - cdata[l],
            ay = cdata[r + 1] - cdata[l + 1],
            az = cdata[r + 2] - cdata[l + 2];
          const bx = cdata[w] - cdata[u],
            by = cdata[w + 1] - cdata[u + 1],
            bz = cdata[w + 2] - cdata[u + 2];
          const nx = by * az - bz * ay,
            ny = bz * ax - bx * az,
            nz = bx * ay - by * ax,
            il = 1 / (Math.hypot(nx, ny, nz) || 1);
          const d = at(i, j);
          cdata[d + 3] = nx * il;
          cdata[d + 4] = ny * il;
          cdata[d + 5] = nz * il;
        }
    }
    dev.queue.writeBuffer(cvb, 0, cdata);
  }
  updateCloth(0, true);
  const F = GPUShaderStage.FRAGMENT,
    V = GPUShaderStage.VERTEX;
  const coreE = [
    { binding: 0, visibility: F | V, buffer: { type: 'uniform' } },
    { binding: 1, visibility: F, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: F, buffer: { type: 'read-only-storage' } },
    { binding: 3, visibility: F, texture: { viewDimension: '2d-array' } },
    { binding: 4, visibility: F, sampler: {} },
    { binding: 5, visibility: F, texture: {} },
    { binding: 6, visibility: F, sampler: {} },
    { binding: 7, visibility: F, texture: { viewDimension: '3d' } },
    { binding: 8, visibility: F, texture: { sampleType: 'depth' } },
    { binding: 9, visibility: F, sampler: { type: 'comparison' } },
    { binding: 10, visibility: F, buffer: { type: 'read-only-storage' } },
  ];
  const rep = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: o.aniso || 4,
  });
  const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const cmp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  await tex.ready;
  if (dev.vkBC7) {
    tex.tex = await dev.vkBC7(tex.tex, 1);
    tex.view = tex.tex.createView({ dimension: '2d-array' });
  }
  const coreB = [
    { buffer: ub },
    { buffer: pb },
    { buffer: ob },
    tex.view,
    rep,
    atl.createView(),
    lin,
    vol.createView(),
    shV,
    cmp,
    { buffer: cb },
  ].map((resource, binding) => ({ binding, resource }));
  const groups = {};
  const groupFor = (pipe) => {
    if (groups[pipe]) return groups[pipe];
    const x = X.group(pipe),
      layout = dev.createBindGroupLayout({ label: 'bld.' + pipe, entries: [...coreE, ...x.entries] });
    return (groups[pipe] = { layout, bind: dev.createBindGroup({ layout, entries: coreB.concat(x.binds) }) });
  };
  const { layout, bind } = groupFor(pipes[0]);
  const CL = [
    {
      arrayStride: CS * 4,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x3' },
        { shaderLocation: 3, offset: 36, format: 'float32x2' },
        { shaderLocation: 4, offset: 44, format: 'uint32' },
      ],
    },
  ];
  const hasCut = B.objs.some((b) => b.ranges.some((r) => r.solid < r.count));
  const mk = (d) => dev.createRenderPipelineAsync(d);
  const fmod = await shaderModule(dev, FINE, 'bld.fine').catch((e) => {
    o.warn && o.warn('bld.fine shader failed: ' + (e?.message || e));
    return null;
  });
  const jobs = {
    fine: fmod
      ? mk({
          label: 'bld.fine',
          layout: 'auto',
          vertex: { module: fmod, entryPoint: 'vs', buffers: VLAYOUT },
          primitive: { cullMode: 'none' },
          depthStencil: {
            format: 'depth32float',
            depthWriteEnabled: true,
            depthCompare: 'less',
            depthBias: 2,
            depthBiasSlopeScale: 1.5,
          },
        }).catch((e) => {
          o.warn && o.warn('bld.fine pipeline failed: ' + (e?.message || e));
          return null;
        })
      : Promise.resolve(null),
  };
  if (!host.external) {
    const pl = dev.createPipelineLayout({ bindGroupLayouts: [...(host.layouts || []), layout] });
    const code = HEAD + host.wgsl + xh + G(COMMON + SURF + BOTH + LIGHT + X.code('both')) + (host.fs || DEFAULT_FS);
    const ccode = HEAD + host.wgsl + G(COMMON + CLOTH + X.cloth) + (host.cfs || DEFAULT_CFS);
    const ms = { count: host.samples || 1 };
    const cull = host.cull ?? 'none';
    const fsSrc = host.fs || DEFAULT_FS;
    const cutCode =
      HEAD + host.wgsl + xh + G(COMMON + SURF + BOTH + LIGHT + X.code('both')) + fsSrc.replace('{', '{ bCutout(i);');
    const [mod, cmod] = await Promise.all([shaderModule(dev, code, 'bld.main'), shaderModule(dev, ccode, 'bld.cloth')]);
    jobs.main = mk({
      label: 'bld.main',
      layout: pl,
      vertex: { module: mod, entryPoint: 'vs', buffers: VLAYOUT },
      fragment: { module: mod, entryPoint: 'fs', targets: host.targets },
      primitive: { cullMode: cull },
      depthStencil: host.depthStencil,
      multisample: ms,
    });
    jobs.cloth = mk({
      label: 'bld.cloth',
      layout: pl,
      vertex: { module: cmod, entryPoint: 'vs', buffers: CL },
      fragment: { module: cmod, entryPoint: 'fs', targets: host.targets },
      primitive: { cullMode: 'none' },
      depthStencil: host.depthStencil,
      multisample: ms,
    });
    if (hasCut) {
      const km = await shaderModule(dev, cutCode, 'bld.cut');
      jobs.cut = mk({
        label: 'bld.cut',
        layout: pl,
        vertex: { module: km, entryPoint: 'vs', buffers: VLAYOUT },
        fragment: { module: km, entryPoint: 'fs', targets: host.targets },
        primitive: { cullMode: 'none' },
        depthStencil: host.depthStencil,
        multisample: ms,
      });
    }
    if (host.shadow) {
      const S = host.shadow;
      const sm = S.wgsl ? await shaderModule(dev, HEAD + S.wgsl + G(COMMON) + SURF + BOTH, 'bld.shadow') : mod;
      const scm = S.wgsl ? await shaderModule(dev, HEAD + S.wgsl + G(COMMON + CLOTH + X.cloth), 'bld.cshadow') : cmod;
      const sl = S.layouts ? dev.createPipelineLayout({ bindGroupLayouts: S.layouts }) : pl;
      jobs.shadow = mk({
        label: 'bld.shadow',
        layout: sl,
        vertex: { module: sm, entryPoint: 'vsShadow', buffers: VLAYOUT },
        primitive: { cullMode: 'none' },
        depthStencil: S.depthStencil,
      });
      jobs.cshadow = mk({
        label: 'bld.cshadow',
        layout: sl,
        vertex: { module: scm, entryPoint: 'vsShadow', buffers: CL },
        primitive: { cullMode: 'none' },
        depthStencil: S.depthStencil,
      });
    }
  }
  const P = {};
  await Promise.all(
    Object.entries(jobs).map(async ([k, p]) => {
      P[k] = await p;
    }),
  );
  let opened = !!o.open;
  const rangeOf = (b, l) => {
    const r = b.ranges[l];
    return opened && r.open ? r.open : r;
  };
  const solidOf = (pass, r) => {
    const n = r.keep ?? r.solid;
    if (n) pass.drawIndexed(n, 1, r.first);
    if (r.more && r.more.solid) pass.drawIndexed(r.more.solid, 1, r.more.first);
  };
  const bakeFine = () => {
    if (!P.fine) {
      U[26] = 0;
      dev.queue.writeBuffer(ub, 104, U, 26, 1);
      return;
    }
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: shV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    if (B.shSize) {
      pass.setPipeline(P.fine);
      pass.setBindGroup(
        0,
        dev.createBindGroup({
          layout: P.fine.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: ob } }],
        }),
      );
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const b of B.objs)
        if (b.tile) {
          pass.setViewport(b.tile[0], b.tile[1], b.tile[2], b.tile[2], 0, 1);
          pass.setScissorRect(b.tile[0], b.tile[1], b.tile[2], b.tile[2]);
          solidOf(pass, rangeOf(b, 0));
          if (b.guests) for (const q of b.guests) solidOf(pass, q.ranges[0]);
        }
    }
    pass.end();
    dev.queue.submit([enc.finish()]);
  };
  bakeFine();
  await tex.ready;
  let list = [];
  const stats = {
    ...B.stats,
    initMs: Math.round(performance.now() - t0),
    surfMs: X.ms,
    surf: X.stats,
    drawn: 0,
    draws: 0,
  };
  function pick(cam, planes, scale = 1, minLod = 0, record = true) {
    const out = [];
    let tris = 0;
    for (const b of B.objs) {
      const c = b.center,
        rad = b.radius;
      if (planes) {
        let vis = true;
        for (const p of planes)
          if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -rad) {
            vis = false;
            break;
          }
        if (!vis) continue;
      }
      const d = (Math.max(0, Math.hypot(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]) - rad * 0.6) * scale) / K.lodScale;
      const ld = b.info.lodDist || [K.lod0, K.lod1];
      if (b.info.maxDist && d > b.info.maxDist) continue;
      let l = K.forceLod >= 0 ? K.forceLod : Math.max(minLod, d < ld[0] ? 0 : d < ld[1] ? 1 : 2);
      l = Math.min(l, b.ranges.length - 1);
      if (b.ranges[l].count) {
        out.push({ r: b.ranges[l], d, one: !!b.info.oneSided });
        tris += b.ranges[l].count / 3;
      }
    }
    out.sort((a, b) => a.d - b.d);
    if (record) {
      stats.drawn = tris;
      stats.draws = out.length;
    }
    return out;
  }
  function select(cam, vp, pxScale = 1) {
    let planes = null;
    if (vp) {
      planes = [];
      const r = (i) => [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
      const r3 = r(3);
      for (const [i, s] of [
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
      ]) {
        const a = r(i),
          p = a.map((v, k) => r3[k] + s * v);
        const l = Math.hypot(p[0], p[1], p[2]);
        planes.push(p.map((v) => v / l));
      }
    }
    return (list = pick(cam, planes, 1 / pxScale));
  }
  const drawSolid = (pass, L = list, side, closed) => {
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const e of L)
      if (e.r.solid && (side === undefined || e.one === side))
        solidOf(pass, opened && !closed && e.r.open ? e.r.open : e.r);
  };
  const drawPart = (pass, L, side, g, closed) => {
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const e of L)
      if (e.one === side) {
        const q = (opened && !closed && e.r.open ? e.r.open : e.r).parts[g];
        for (let k = 0; k < q.length; k += 2) pass.drawIndexed(q[k + 1], 1, q[k]);
      }
  };
  const drawCut = (pass, L = list) => {
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const e of L) {
      const r = opened && e.r.open ? e.r.open : e.r,
        at = r.cutAt ?? r.solid;
      if (r.count > at) pass.drawIndexed(r.count - at, 1, r.first + at);
      if (r.more && r.more.count > r.more.solid)
        pass.drawIndexed(r.more.count - r.more.solid, 1, r.more.first + r.more.solid);
    }
  };
  const drawCloth = (pass) => {
    if (!cloths.length) return;
    pass.setVertexBuffer(0, cvb);
    pass.setIndexBuffer(cib, 'uint32');
    pass.drawIndexed(ci);
  };
  const drawCasters = (pass, lod = 1, filter = null) => {
    pass.setVertexBuffer(0, vb);
    pass.setIndexBuffer(ib, 'uint32');
    for (const b of B.objs) {
      if (filter && !filter(b)) continue;
      solidOf(pass, rangeOf(b, Math.min(typeof lod === 'function' ? lod(b) : lod, b.ranges.length - 1)));
    }
  };
  const parts = {};
  if (split) {
    stats.split = { ms: splitMs };
    for (const S of split) {
      if (S.why) {
        stats.split[S.pipe] = S.why;
        if (!/^no /.test(S.why) && o.warn) o.warn(`${S.pipe} drawn with one shared shader, which is slower: ${S.why}`);
        continue;
      }
      const C = core(S.pipe);
      if (deep[S.pipe]) {
        parts[S.pipe] = deep[S.pipe];
        stats.split.deepMs = deepMs;
        globalThis.__split = stats.split;
        stats.split[S.pipe] = parts[S.pipe].map((q) => `${q.name}:${q.tris}`).join(' ');
        continue;
      }
      parts[S.pipe] = S.groups.map((q) => {
        const code = xh + G(trim(C, q) + X.part(S.pipe, { ...q, only: q.name !== 'shared' && !q.onlyGlass }));
        return { name: q.name, i: q.i, glass: q.glass, onlyGlass: !!q.onlyGlass, code };
      });
      stats.split[S.pipe] =
        S.groups.map((q) => `${[q.name, ...q.take.filter((n) => n !== q.name)].join('+')}:${q.tris}`).join(' ') +
        (S.mixed ? ` (${S.mixed} mixed)` : '');
    }
  }
  const api = {
    parts,
    drawPart,
    direct:
      split && canDirect(core('both')) && ['houses', 'other'].every((p) => X.mods(p).every((m) => canDirect(m.wgsl)))
        ? direct
        : (s) => s,
    stats,
    knobs: K,
    bind,
    layout,
    groupFor,
    cutPipe,
    group: grp,
    select,
    pick,
    update: updateCloth,
    drawSolid,
    drawCut,
    drawCloth,
    drawCasters,
    hasCut,
    hasCloth: cloths.length > 0,
    clothLayout: CL,
    vertLayout: VLAYOUT,
    code: xh + G(core('houses') + X.code('houses')),
    codeOther: xh + G(core('other') + X.code('other')),
    codeBoth: xh + G(core('both') + X.code('both')),
    clothCode: G(COMMON + CLOTH + X.cloth),
    codeCut: xh + G(cutLean || slim(core(cutPipe === 'cut' ? 'both' : cutPipe)) + X.code(cutPipe, true)),
    surf: X,
    set(k) {
      Object.assign(K, k);
      for (const [n, v] of Object.entries(k.x || {})) {
        const at = SLOTK[n];
        if (at !== undefined) U.set(v.slice(0, 4), 28 + at * 4);
      }
      writeU();
    },
    tick(t) {
      U[24] = t;
      U[25] = (U[25] + 1) % 64;
      dev.queue.writeBuffer(ub, 96, U, 24, 2);
    },
    setOpen(on) {
      on = !!on;
      if (on === opened) return false;
      opened = on;
      if (B.shSize) bakeFine();
      return true;
    },
    setSun(dir) {
      X.setSun([dir[0], dir[1], dir[2]]);
      if (!B.shSize) return;
      fitFine(B.objs, B.obuf, norm([dir[0], dir[1], dir[2]]), B.shSize, B.fineTexel);
      dev.queue.writeBuffer(ob, 0, B.obuf);
      bakeFine();
    },
    draw(pass) {
      pass.setPipeline(P.main);
      pass.setBindGroup(grp, bind);
      drawSolid(pass);
      if (P.cut) {
        pass.setPipeline(P.cut);
        pass.setBindGroup(grp, bind);
        drawCut(pass);
      }
      if (cloths.length) {
        pass.setPipeline(P.cloth);
        pass.setBindGroup(grp, bind);
        drawCloth(pass);
      }
    },
    drawShadow(pass, lod = 1, filter = null, cloth = true) {
      if (!P.shadow) return;
      pass.setPipeline(P.shadow);
      if (!host.shadow.layouts) pass.setBindGroup(grp, bind);
      drawCasters(pass, lod, filter);
      if (cloth && cloths.length) {
        pass.setPipeline(P.cshadow);
        if (!host.shadow.layouts) pass.setBindGroup(grp, bind);
        drawCloth(pass);
      }
    },
    dispose() {
      X.dispose();
      for (const r of [vb, ib, pb, ob, ub, atl, vol, sh, cvb, cib, cb, tex.tex]) r && r.destroy();
    },
  };
  return api;
}
