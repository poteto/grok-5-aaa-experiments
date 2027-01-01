//
//
//
import { register } from './brisk-trim.js';
//<DEF>
const KEEP = ['tiles', 'decal', 'loco', 'gear'];
const CFG = {
  whole: ['metal', 'wood', 'cloth'],
  some: ['bark', 'char', 'deadwood', 'rock', 'rail'],
  calls: [
    'matAniso',
    'matBase',
    'matBinding',
    'matBound',
    'matCarIn',
    'matCol',
    'matDiff',
    'matErr',
    'matF',
    'matFLight0',
    'matFamilies',
    'matFoliageCol',
    'matFoliageLight',
    'matIn',
    'matInAxis',
    'matInLocal',
    'matL',
    'matLayer',
    'matLight',
    'matLightG',
    'matLoad',
    'matLocoIn',
    'matMetal',
    'matOf',
    'matP',
    'matPx',
    'matQ',
    'matRunGear',
    'matSat',
    'matSoot',
    'matSpecOcc',
    'matTrackIn',
    'matVehicleLight',
    'matView',
    'matW',
    'matWait',
    'matWall',
    'matWoodMoving',
    'matWoodPaint',
  ],
  more: [
    'gear',
    'steel',
    'tyre',
    'paintBlack',
    'metal',
    'misc',
    'wood',
    'woodPaint',
    'timber',
    'deck',
    'roof',
    'glass',
    'cloth',
    'canvas',
    'canvasFlap',
    'sacking',
    'rope',
    'logs',
    'log',
    'iron',
    'paint',
    'brass',
    'copper',
    'coal',
    'castIron',
  ],
};
const CNT = {
  decal0: 2,
  loco0: 2,
  loco1: 5,
  gear0: 4,
  gear1: 3,
  gear2: 7,
  dust0: 2,
  dust1: 3,
  dust2: 4,
  dust3: 2,
  dust4: 4,
  dust5: 7,
};
let learn = null;
const no = (m) => {
  throw new Error(m);
};
const clean = (s) => s.replace(/\/\*bk:[^*]*\*\//g, '');
function ed(src, name) {
  let q = 0;
  const E = {
    s: src,
    at(a) {
      const i = E.s.indexOf(a);
      if (i < 0 || E.s.indexOf(a, i + 1) >= 0) no('anchor ' + a.slice(0, 40));
      return i;
    },
    has(...L) {
      for (const a of L) E.at(a);
      return E;
    },
    rep(a, b) {
      const i = E.at(a);
      E.s = E.s.slice(0, i) + b + E.s.slice(i + a.length);
      return E;
    },
    after(a, b) {
      return E.rep(a, a + b);
    },
    before(a, b) {
      return E.rep(a, b + a);
    },
    //
    is(...L) {
      for (const re of L) {
        const n = (clean(src).match(new RegExp(re, 'g')) || []).length,
          k = name + q++;
        if (learn) learn[k] = n;
        else if (n !== CNT[k]) no(`${re} x${n}`);
      }
      return E;
    },
  };
  return E;
}
const rewrite = (D, s) => {
  const E = ed(s, D.id);
  D.go(E);
  return E.s;
};

const SD = 'textureSampleLevel(sdDen, sLin, sdTile(q, k, SD_N), 0.0)';
//
//
const READS = [
  'core/common.js',
  'core/eng/brisk-fit-train.js',
  'core/engine.js',
  'lib/materials/index.js',
  'lib/materials/tex.js',
  'parts/cover/index.js',
  'parts/cover/render.js',
  'parts/forest/far.js',
  'parts/forest/trees/shipped.js',
  'parts/terrain/dress/ground.js',
  'parts/terrain/farhost.js',
  'parts/terrain/flint/dress/meadow.js',
  'parts/terrain/land.js',
  'parts/terrain/rock/index.js',
  'parts/train/groups.js',
  'parts/train/haul/core/hooks.js',
  'parts/train/haul/core/surf.js',
  'parts/train/haul/loco/index.js',
  'parts/train/haul/loco/trim.js',
  'parts/train/hero/loco.js',
  'parts/train/index.js',
  'parts/train/libshader.js',
  'parts/train/shader.js',
  'parts/train/wear/gear/index.js',
  'parts/works/adapt.js',
  'parts/works/ascent/index.js',
  'parts/works/index.js',
  'parts/works/palette.js',
  'parts/works/shader.js',
  'parts/works/swift-works.js',
  'parts/works/wear/index.js',
  'scene.js',
];
const DEFS = [
  {
    id: 'tiles',
    scan: [
      [
        '',
        '\\bmat(WGSL|Bind|Train|ToneOnly|Families|Surface|S|SHex|Raw|RawD|Tap|TI)\\b|\\bMAT_T_|\\btMat\\b|\\bmatTexG\\b|materials/index\\.js|\\b(ctx|eng|this)\\??\\.mat(erials)?\\??\\.(texture|layers|view)',
      ],
    ],
    far: [
      [
        'lib/materials/tex.js',
        "const tex = dev.createTexture({ label: 'materials', size: [TILE_N, TILE_N, layers], format: 'rgba8unorm', mipLevelCount: TILE_MIPS,",
      ],
      [
        'lib/materials/tex.js',
        "const view = (l, m) => tex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });",
      ],
      [
        'lib/materials/tex.js',
        'for (let i = 0; i < tiles.length; i++) {\n      const e = dev.createCommandEncoder();\n      run(e, gens[i], [av, bv], TILE_N);',
      ],
      ['lib/materials/tex.js', "return { view: tex.createView({ dimension: '2d-array' }), sampler, texture: tex,"],
      ['lib/materials/index.js', 'pending = bakeTiles(device, NOISE_WGSL, TILES)'],
      ['lib/materials/index.js', "{ tex: 'tMat', smp: 'sMat' }"],
      ['lib/materials/index.js', 'if (bound(ctx) || o.off || !ctx.device) return'],
    ],
  },
  {
    id: 'decal',
    f: 'parts/train/index.js',
    scan: [
      ['parts/train/', '\\bdtx\\b|\\bdtex\\b|haul-decal|decalPre|huDecal', 1],
      ['core/', '\\bdtx\\b|huDecal', 1],
    ],
    go: (E) => {
      E.is('\\bdtex\\b');
      E.has('dev.queue.copyExternalImageToTexture({ source: c }, { texture: tex, mipLevel: l }, [w, h]);');
      E.rep(
        `const levels = Math.log2(atl.W) - 3,
    tex = dev.createTexture({
      size: [atl.W, atl.H],
      format: 'rgba8unorm',`,
        `const levels = Math.log2(atl.W) - 3,
    tex = dev.createTexture({
      size: [atl.W, atl.H],
      format:  __bv.decal(atl.W, atl.H, levels) ,`,
      );
    },
  },
  {
    id: 'loco',
    f: 'parts/train/hero/loco.js',
    scan: [
      ['parts/train/', '\\b(hlD|tTap|hTender|hSurf|hlMain)\\b', 1],
      ['core/', '\\b(hlD|tTap|hTender|hSurf|hlMain)\\b', 1],
    ],
    go: (E) => {
      E.has(
        'const src = () => SRC || (SRC = wearSrc(locoSrc()));',
        'texBinding(21, b)',
        'res: [a, b, ub]',
        `export const help = (o) => '';
export const pre = (o) => '';
export const late = (o) => '';
export const light = (o) => '';
export const post = (o) => '';`,
      );
      E.is('\\bsrc\\(\\)', '\\b(hlVar|hlPrev)\\(');
      E.rep('const wrP = wearLoad(ctx, dev);', '__bv.arm(); const wrP = wearLoad(ctx, dev);');
      E.rep(
        `const a = texture(dev, im.slice(0, 2)),
    b = texture(dev, im.slice(2));`,
        'const a = texture(dev, im.slice(0, 2)) ; let b = __bv.later(texture, dev, im.slice(2));',
      );
      E.rep(
        'const wr = await wrP;\n  ready = true;',
        `const wr = await wrP;
  ready = true; b = __bv.loco(b, wr, src);`,
      );
    },
  },
  {
    id: 'gear',
    f: 'parts/train/wear/gear/index.js',
    need: ['loco'],
    scan: [['parts/train/', '\\b(wgTap|wgU|wgT|wgMotion|wgWc|wgIron)\\b', 1]],
    go: (E) => {
      E.has(
        'let uv = clamp(q * m.xy + m.zw, b.xy, b.zw);',
        'let l = clamp(hL + log2(abs(m.x) * ${f(AW)}) + bias, 0.0, 4.5);',
        'texBinding(34, a)',
        'res: [a, b, ub]',
        `D.set(
      [
        sx,
        sy,
        r[0] / AW - e[0] * sx,
        r[1] / AH - e[1] * sy,
        (r[0] + 1) / AW,
        (r[1] + 1) / AH,
        (r[0] + r[2] - 1) / AW,
        (r[1] + r[3] - 1) / AH,
      ],
      (NU + i * 2) * 4,
    );`,
      );
      E.is('\\bwgU\\b', '\\bwgT\\b', '\\bwgTap\\(');
      E.rep(
        `const a = texture(dev, im.slice(0, 2)),
    b = texture(dev, im.slice(2));`,
        `const a =  DEV ? texture(dev, im.slice(0, 2) ) : __bv.later(texture, dev, im.slice(0, 2), 1 ),
    b = texture(dev, im.slice(2));`,
      );
      E.rep(
        'else dev.queue.writeBuffer(ub, 0, D);',
        'else { dev.queue.writeBuffer(ub, 0, D); __bv.gear(a, D, ub, SLOT.map(n => CH[n].r), AW, AH); }',
      );
    },
  },
  {
    id: 'dust',
    f: 'parts/surge/dust.js',
    opt: 1,
    go: (E) => {
      E.is(
        '\\bsdDen\\b',
        '\\bsdD\\(',
        '(?<![\\w.])den\\b',
        '\\btDen\\b',
        'D\\.(vox|lit|mask)\\b',
        '\\bU\\[[01]\\]|U\\.set\\(\\[k|sdU\\.k\\.[xy]',
      )
        .has(
          SD,
          'sdD(q - fl.xyz * (f * dt) * inv, sdU.k.x); let B = sdD(q + fl.xyz * ((1.0 - f) * dt) * inv, sdU.k.y);',
          'U.set([k, k + 1, f,',
          'let k = 0; while (k < K - 2 && M.keys[k + 1] <= t) k++;',
          'let c = clamp(q, 0.5 / n, 1.0 - 0.5 / n);',
          'return (c + vec3f(tx, ty, 0.0)) / SD_AT;',
          'for (let k = 0; k < K; k++) { const ox = (k % tx) * nx, oy = Math.floor(k / tx) * ny;\n    for (let z = 0, c = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++, c++) { if (!D.mask[k * CN + c]) continue;\n      let s = bi++ * 64;\n      for (let w = 0; w < 4; w++) for (let v = 0; v < 4; v++) { const o = (((z * 4 + w) * AH + oy + y * 4 + v) * AW + ox + x * 4) * 2; for (let u = 0; u < 4; u++, s++) { den[o + u * 2] = lut[D.vox[s]]; den[o + u * 2 + 1] = lut2[D.lit[s]]; } } } }',
          'lut[i] = Math.min(255, Math.round(i / M.lv * 255)); lut2[i] = Math.min(255, Math.round(i / M.llv * 255));',
          'dispose() { res.forEach(r => r.destroy());',
        )
        .rep(
          'const den = new Uint8Array(AW * AH * nz * 2), lut',
          'const __bd = __bv.dust(d, D, AW * AH * nz * 2), den = __bd ? null : new Uint8Array(AW * AH * nz * 2), lut',
        )
        .rep(
          'let bi = 0;\n  for (let k = 0; k < K; k++) {',
          'let bi = 0;\n  for (let k = 0; k < (__bd ? 0 : K); k++) {',
        )
        .rep(
          "const tDen = up3([AW, AH, nz], 'rg8unorm', 2, den),",
          "const tDen = __bd ? (res.push(__bd), __bd.tex) : up3([AW, AH, nz], 'rg8unorm', 2, den),",
        )
        .rep('if (vol) {\n', 'if (vol) { if (__bd) __bd.fill(U[0], U[1]);\n');
    },
  },
];
//</DEF>
let S,
  skip = null;
const has = (k) => !KEEP || KEEP.includes(k);
const on = (k) => !!S.on && has(k) && !(skip && skip.test(k));
const mb = (v) => Math.round(v / 1e5) / 10;
let tot = {};
function count(k, n) {
  tot[k] = (tot[k] || 0) + n;
  S.stats.gpu[k] = mb(tot[k]);
  let t = 0;
  for (const q in tot) t += tot[q];
  S.stats.gpuMB = mb(t);
  S.use(k);
}
const miss = (k, e) => {
  (S.stats.skip ||= {})[k] = String(e?.message || e);
};
//
const bytes = (w, h, L = 1, n = 1, b = 4) => {
  let s = 0;
  for (let m = 0; m < n; m++) s += Math.max(1, w >> m) * Math.max(1, h >> m) * L * b;
  return s;
};
const chain = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
const files = {};
for (const D of DEFS)
  if (D.f && has(D.id))
    (files[D.f] ||= []).push((s) => {
      if (!on(D.of || D.id)) return null;
      try {
        return rewrite(D, s);
      } catch (e) {
        miss(D.id, e);
        return null;
      }
    });
function begin(S, q, name) {
  const G = globalThis;
  //
  for (const k of Object.keys(G))
    if (
      /^(flintRec|__forgeRec|__bm(Rec|Learn)|__swiftRecPipes|__briskShaveOff|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(
        k,
      ) &&
      G[k]
    )
      throw 'recording';
  const k = q.get(`brisk.${name}.skip`);
  try {
    skip = k ? new RegExp(k) : null;
  } catch {
    skip = null;
  }
  tot = {};
  Object.assign(S.stats, { gpuMB: 0, gpu: {} });
}
//
function under(dev, f) {
  const nat = dev.createShaderModule.bind(dev);
  dev.createShaderModule = (d) => {
    let c = d?.code;
    if (typeof c === 'string') {
      try {
        const r = f(c);
        if (r !== c) d = { ...d, code: r };
      } catch (e) {
        miss('shader', e);
      }
    }
    return nat(d);
  };
  return nat;
}

//
function graph(src) {
  const c = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, ''),
    F = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    let j = c.indexOf('{', m.index),
      d = 0;
    for (; j < c.length; j++) {
      const x = c.charCodeAt(j);
      if (x === 123) d++;
      else if (x === 125 && !--d) break;
    }
    if (F.has(m[1])) no('twice ' + m[1]);
    F.set(m[1], c.slice(m.index, j + 1));
    re.lastIndex = j;
  }
  return F;
}
function reach(F, roots, cut) {
  const seen = new Set(),
    st = [...roots];
  while (st.length) {
    const f = st.pop();
    if (seen.has(f) || !F.has(f)) continue;
    seen.add(f);
    for (const x of F.get(f).matchAll(/\b([A-Za-z_]\w*)\s*\(/g))
      if (F.has(x[1]) && !seen.has(x[1]) && !(cut && cut(f, x[1]))) st.push(x[1]);
  }
  return seen;
}

//
//
//
function tilePlan(M) {
  const T = M.MAT_TILES;
  if (!Array.isArray(T) || T.length < 2) no('no tiles');
  const ctx = { matBound: true, materials: { ok: true }, param: (k, d) => d };
  const code = M.matWGSL(ctx, null);
  if (!code.includes('textureSampleGrad(tMat, sMat, uv, t * 2')) no('sampling differs');
  const F = graph(code),
    idx = new Map(T.map((k, i) => [k, i]));
  for (const m of code.matchAll(/const MAT_T_(\w+) = (\d+);/g)) if (idx.get(m[1]) !== +m[2]) no('tile order');
  const roots = [...CFG.calls];
  const base = graph(M.matWGSL(ctx, []));
  const more = (CFG.more || []).filter((n) => M.MAT_FAMILIES.includes(n) || M.MAT[n] !== undefined);
  const whole = [...new Set([...CFG.whole, ...more.filter((n) => M.MAT_FAMILIES.includes(n))])];
  const some = [
    ...new Set([...CFG.some, ...more.filter((n) => !M.MAT_FAMILIES.includes(n) && !whole.includes(M.MAT_FAMILY[n]))]),
  ];
  if (whole.length)
    for (const f of graph(M.matWGSL(ctx, whole)).keys()) if (!base.has(f) && f !== 'matSurface') roots.push(f);
  for (const f of base.keys()) roots.push(f === 'matSurface' ? '' : f);
  //
  let cut = null;
  if (some.length) {
    for (const n of some) if (M.MAT[n] === undefined) no('no material ' + n);
    const s = graph(M.matWGSL(ctx, some)).get('matSurface');
    if (!s) no('no matSurface');
    for (const x of s.matchAll(/return (\w+)\(/g)) roots.push(x[1]);
    const land = some.filter((n) => M.MAT_FAMILY[n] === 'land');
    const one = F.get('matGOne') || '',
      ls = F.get('matLandS') || '';
    if (
      land.every((n) => n === 'rock' || n === 'rockFresh') &&
      /if \(id == MAT_rock \|\| id == MAT_rockFresh\) \{[^{}]*(\{[^{}]*\}[^{}]*)*\} else \{\s*let M = matGMeso\(m, C\); o = matGLoose\(/.test(
        one,
      ) &&
      one.split('matGLoose(').length === 2 &&
      /^\s*fn matLandS\(id: u32, m: MatIn\) -> Surf \{\s*let C = matGMake\(m\); return matGFinish\(matGOne\(id, m, C, /.test(
        ls,
      ) &&
      !CFG.calls.some((n) => /^matG|^matLand/.test(n) && F.has(n))
    )
      cut = (a, b) => a === 'matGOne' && b === 'matGLoose';
  }
  const used = new Set();
  const R = reach(F, roots, cut);
  for (const f of R) {
    const b = F.get(f);
    for (const m of b.matchAll(/MAT_T_(\w+)(?=(.{0,6}))/g)) {
      const i = idx.get(m[1]);
      if (i === undefined) no(m[1]);
      if (/^\s*\+\s*t\b/.test(m[2]) && f === 'matGTile') {
        for (const g of R)
          for (const x of F.get(g).matchAll(/(?<!fn )\bmatGTile\(\s*([^,]+),/g)) {
            if (!/^\d+$/.test(x[1])) no('computed tile in ' + g);
            used.add(i + +x[1]);
          }
      } else if (/^\s*[,)\]]/.test(m[2])) used.add(i);
      else no('tile arithmetic in ' + f);
    }
    if (!/^(matS|matSHex|matGTile)$/.test(f))
      for (const x of b.slice(b.indexOf('{')).matchAll(/\bmat(S|SHex|Raw|RawD|Tap)\(\s*([^,]+),/g))
        if (!/^MAT_T_\w+$/.test(x[2])) no('computed tile in ' + f);
    if (!/^mat(Tap|Raw|RawD)$/.test(f) && /\btMat\b/.test(b)) no('direct read in ' + f);
  }
  if (!used.size || used.size === T.length) no('nothing to drop');
  let n = 0;
  const map = T.map((k, i) => (used.has(i) ? n++ : -1));
  //
  let e = 't',
    sh = 0,
    first = -1;
  const moved = [];
  map.forEach((v, i) => {
    if (v < 0) {
      if (first < 0) first = i;
      return;
    }
    if (i - v !== sh) {
      sh = i - v;
      e = `select(${e}, t - ${sh}, t >= ${i})`;
    }
    if (sh) moved.push(T[i]);
  });
  return {
    T,
    map,
    n,
    e,
    moved: moved.length
      ? new RegExp(
          `(?<!const )MAT_T_(${moved.join('|')})\\b|\\bmat(S|SHex|Raw|RawD|Tap)\\(\\s*(${moved.map((k) => idx.get(k)).join('|')})i?\\s*,`,
        )
      : null,
  };
}

//
let plan = null,
  nat = null,
  dustOn = false,
  dustLive = false,
  armed = false,
  gear = null;
const SD2 =
  'textureSampleLevel(sdDen, sLin, (clamp(q, 0.5 / SD_N, 1.0 - 0.5 / SD_N) + vec3f(k - 2.0 * floor(k * 0.5), 0.0, 0.0)) * vec3f(0.5, 1.0, 1.0), 0.0)';
function fix(c) {
  if (plan?.moved && c.includes('t * 2') && plan.moved.test(c))
    c = c.replace(/(textureSampleGrad\(\s*tMat\s*,\s*sMat\s*,\s*uv\s*,\s*)t \* 2\b/g, (m, a) => `${a}${plan.e} * 2`);
  if (dustOn && c.includes(SD)) c = c.split(SD).join(SD2);
  return c;
}

const NOP = { getBindGroupLayout: () => NOP };
function tileDev(dev, P) {
  const gone = new Set(P.T.filter((k, i) => P.map[i] < 0).map((k) => 'tile ' + k)),
    dead = new Set();
  const F = {
    createTexture(d) {
      if (d.label !== 'materials' || d.size?.[2] !== P.T.length * 2) return dev.createTexture(d);
      const [w, h] = d.size,
        t = dev.createTexture({ ...d, size: [w, h, Math.max(2, P.n * 2)] });
      t.createView = (v) => {
        if (v?.arrayLayerCount === 1) {
          const l = v.baseArrayLayer || 0,
            to = P.map[l >> 1];
          if (to < 0) return NOP;
          v = { ...v, baseArrayLayer: to * 2 + (l & 1) };
        }
        return GPUTexture.prototype.createView.call(t, v);
      };
      count('tiles', bytes(w, h, (P.T.length - P.n) * 2, d.mipLevelCount || 1));
      return t;
    },
    //
    createShaderModule(d) {
      const m = dev.createShaderModule(d);
      if (gone.has(d.label)) dead.add(m);
      return m;
    },
    createComputePipelineAsync(d) {
      if (dead.has(d.compute?.module)) return Promise.resolve(NOP);
      return dev.createComputePipelineAsync(d);
    },
    createBindGroup(d) {
      return d.layout === NOP || d.entries.some((e) => e.resource === NOP) ? NOP : dev.createBindGroup(d);
    },
    createCommandEncoder(d) {
      const e = dev.createCommandEncoder(d),
        b = e.beginComputePass.bind(e);
      e.beginComputePass = (x) => {
        const c = b(x),
          s = c.setPipeline.bind(c),
          g = c.setBindGroup.bind(c),
          w = c.dispatchWorkgroups.bind(c);
        let off = false;
        c.setPipeline = (p) => {
          if (p === NOP) off = true;
          else s(p);
        };
        c.setBindGroup = (k, G, ...r) => {
          if (G === NOP) off = true;
          else g(k, G, ...r);
        };
        c.dispatchWorkgroups = (...r) => {
          if (!off) w(...r);
        };
        return c;
      };
      return e;
    },
  };
  return new Proxy(dev, {
    get: (o, k) => {
      if (Object.hasOwn(F, k)) return F[k];
      const v = o[k];
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
}

//
//
function slots(F, R) {
  const out = new Set();
  const val = (x, f, d = 0) => {
    x = x.trim();
    if (d > 4) no('deep');
    let m;
    if ((m = /^(\d+)u?$/.exec(x))) {
      out.add(+m[1]);
      return;
    }
    if ((m = /^select\((.*)\)$/.exec(x))) {
      const A = args(m[1]);
      val(A[0], f, d + 1);
      val(A[1], f, d + 1);
      return;
    }
    if ((m = /^(\w+)\([^()]*\)$/.exec(x)) && F.has(m[1])) {
      const r = /^fn[^{]*\{\s*return ([^;{}]*);\s*\}$/.exec(F.get(m[1]));
      if (!r) no(m[1]);
      val(r[1], m[1], d + 1);
      return;
    }
    if (/^\w+$/.test(x)) {
      const b = F.get(f),
        body = b.slice(b.indexOf('{'));
      if (
        !new RegExp(`var ${x} = \\d+u;`).test(body) ||
        new RegExp(`&${x}\\b|\\b${x}\\s*[-+*/|&^]=|\\b${x}(\\+\\+|--)`).test(body)
      )
        no('slot ' + x);
      for (const a of body.matchAll(new RegExp(`(?<![\\w.])${x}\\s*=(?!=)\\s*([^;]*);`, 'g'))) val(a[1], f, d + 1);
      return;
    }
    no('slot ' + x);
  };
  for (const f of R) {
    const b = F.get(f),
      body = b.slice(b.indexOf('{'));
    if (f !== 'wgTap' && /\bwg[TU]\b/.test(body)) no('read in ' + f);
    for (const m of body.matchAll(/\bwgTap\(/g)) {
      const A = args(body.slice(m.index + 6));
      val(A[0], f);
    }
  }
  return out;
}
function args(s) {
  const A = [];
  let d = 0,
    a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') d++;
    else if (c === ')') {
      if (!d--) {
        A.push(s.slice(a, i));
        return A;
      }
    } else if (c === ',' && !d) {
      A.push(s.slice(a, i));
      a = i + 1;
    }
  }
  return A;
}

//
function crop(dev, imgs, rows) {
  const w = imgs[0].width,
    h = imgs[0].height,
    n = chain(w, rows);
  const tex = dev.createTexture({ size: [w, rows, imgs.length], format: 'rgba8unorm', mipLevelCount: n, usage: 22 });
  imgs.forEach((im, k) => {
    let src = im,
      W = w,
      H = h;
    for (let m = 0; m < n; m++) {
      if (m) {
        const c = new OffscreenCanvas(W, H),
          x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(src, 0, 0, W, H);
        src = c;
      }
      dev.queue.copyExternalImageToTexture({ source: src }, { texture: tex, mipLevel: m, origin: [0, 0, k] }, [
        W,
        Math.max(1, rows >> m),
      ]);
      W = Math.max(1, W >> 1);
      H = Math.max(1, H >> 1);
    }
  });
  return tex;
}

const api = {
  //
  dev(dev, M, q) {
    plan = null;
    dustOn = dustLive = armed = false;
    gear = null;
    nat = null;
    if (!S.on) return;
    if (on('tiles') && M)
      try {
        for (const k of q.keys()) if (/^(worksmat|mattrain)$/.test(k)) no('query ' + k);
        plan = tilePlan(M);
        S.stats.tiles = plan.T.filter((k, i) => plan.map[i] < 0).join(' ');
      } catch (e) {
        plan = null;
        miss('tiles', e);
      }
    dustOn = on('dust');
    if (plan?.moved || dustOn) nat = under(dev, fix);
  },
  //
  post(r, dev) {
    if (nat && dustOn) {
      const o = dev.createShaderModule.bind(dev);
      dev.createShaderModule = (d) => (!dustLive && typeof d?.code === 'string' && d.code.includes(SD) ? nat(d) : o(d));
    }
    return r;
  },
  tiles(make) {
    return plan ? (d, c) => make(tileDev(d, plan), c) : make;
  },

  decal(w, h, n) {
    if (!on('decal')) return 'rgba8unorm';
    count('decal', bytes(w, h, 1, n, 2));
    return 'rg8unorm';
  },

  arm() {
    armed = on('loco');
    gear = null;
  },
  later(make, dev, im, g) {
    if (!armed || !im[0]?.width) return make(dev, im);
    const v = {};
    return { bv: 1, make, dev, im, v, createView: () => v, destroy() {} };
  },
  gear(a, D, ub, R, W, H) {
    if (a.bv) gear = { a, D, ub, R, W, H };
  },
  loco(b, wr, src) {
    armed = false;
    let F = null,
      R = null;
    try {
      F = graph(src());
      if (!F.has('hlMain')) no('no hlMain');
      R = reach(F, ['hlMain', 'hlVar']);
    } catch (e) {
      miss('loco', e);
      R = null;
    }
    const full = (x) => x.make(x.dev, x.im),
      size = (x) => bytes(x.im[0].width, x.im[0].height, x.im.length, chain(x.im[0].width, x.im[0].height));
    let out = b;
    if (b.bv) {
      if (R && ![...R].some((f) => /\bhlD\b/.test(F.get(f)))) {
        out = b.dev.createTexture({ size: [1, 1, 2], format: 'rgba8unorm', usage: 4 });
        count('loco', size(b));
      } else out = full(b);
    }
    const G = gear;
    gear = null;
    if (G) {
      const { a, D, ub, W, H } = G;
      let t = null;
      const bi = wr.bindings.findIndex((x) => x.entry?.resource === a.v),
        ri = wr.res.indexOf(a);
      try {
        if (R && bi >= 0 && ri >= 0 && a.im[0].width === W && a.im[0].height === H) {
          const tap = F.get('wgTap') || '';
          if (!tap.includes('let m = wgU[0u + c * 2u]; let b = wgU[1u + c * 2u];') || !tap.includes('0.0, 4.5);'))
            no('wgTap differs');
          let low = 0;
          for (const s of slots(F, R))
            if (G.R[s]) low = Math.max(low, G.R[s][1] + G.R[s][3]);
            else if (s !== 99) no('slot ' + s);
          //
          let rows = H;
          while (rows / 2 >= low + 48 && rows > 256) rows /= 2;
          if (low && rows < H) {
            t = crop(a.dev, a.im, rows);
            const k = H / rows;
            for (let i = 1; i < D.length; i += 2) D[i] *= k;
            a.dev.queue.writeBuffer(ub, 0, D);
            count('gear', size(a) - bytes(W, rows, a.im.length, chain(W, rows)));
          }
        }
      } catch (e) {
        miss('gear', e);
      }
      t ||= full(a);
      if (bi >= 0)
        wr.bindings[bi] = {
          ...wr.bindings[bi],
          entry: { ...wr.bindings[bi].entry, resource: t.createView({ dimension: '2d-array' }) },
        };
      if (ri >= 0) wr.res[ri] = t;
    }
    return out;
  },

  //
  dust(d, D, whole) {
    if (!dustOn || !nat) return null;
    try {
      const M = D.meta,
        [nx, ny, nz] = M.n,
        K = M.keys.length,
        cx = nx / 4,
        cy = ny / 4,
        cz = nz / 4,
        CN = cx * cy * cz;
      if (!Number.isInteger(CN) || D.mask.length < K * CN || D.lit.length !== D.vox.length) no('layout');
      const lut = new Uint8Array(256),
        lut2 = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        lut[i] = Math.min(255, Math.round((i / M.lv) * 255));
        lut2[i] = Math.min(255, Math.round((i / M.llv) * 255));
      }
      const B = new Uint32Array(D.vox.length >> 1),
        b8 = new Uint8Array(B.buffer);
      for (let i = 0; i < D.vox.length; i++) {
        b8[i * 2] = lut[D.vox[i]];
        b8[i * 2 + 1] = lut2[D.lit[i]];
      }
      const keys = [];
      let bi = 0;
      for (let k = 0; k < K; k++) {
        const L = [],
          lo = [cx, cy, cz],
          hi = [0, 0, 0],
          s0 = bi;
        for (let z = 0, c = 0; z < cz; z++)
          for (let y = 0; y < cy; y++)
            for (let x = 0; x < cx; x++, c++)
              if (D.mask[k * CN + c]) {
                L.push(c);
                bi++;
                if (x < lo[0]) lo[0] = x;
                if (y < lo[1]) lo[1] = y;
                if (z < lo[2]) lo[2] = z;
                if (x >= hi[0]) hi[0] = x + 1;
                if (y >= hi[1]) hi[1] = y + 1;
                if (z >= hi[2]) hi[2] = z + 1;
              }
        keys.push({ L: Uint32Array.from(L), s0, lo, hi });
      }
      if (bi * 64 > D.vox.length) no('bricks');
      const tex = d.createTexture({ size: [nx * 2, ny, nz], dimension: '3d', format: 'rg8unorm', usage: 6 });
      const O = new Uint32Array((nx * ny * nz) / 2),
        held = [-1, -1];
      const put = (k) => {
        const s = k & 1,
          was = held[s];
        if (was === k) return;
        held[s] = k;
        const N = keys[k],
          P = was < 0 ? null : keys[was];
        let lo = N.lo,
          hi = N.hi;
        if (P && P.L.length) {
          if (N.L.length) {
            lo = lo.map((v, a) => Math.min(v, P.lo[a]));
            hi = hi.map((v, a) => Math.max(v, P.hi[a]));
          } else {
            lo = P.lo;
            hi = P.hi;
          }
        }
        if (hi[0] <= lo[0]) return;
        const w = (hi[0] - lo[0]) * 2,
          h = (hi[1] - lo[1]) * 4,
          dp = (hi[2] - lo[2]) * 4;
        O.fill(0, 0, w * h * dp);
        for (let i = 0, q = N.s0 * 32; i < N.L.length; i++) {
          const c = N.L[i],
            x = c % cx,
            y = ((c / cx) | 0) % cy,
            z = (c / (cx * cy)) | 0;
          let o = ((z - lo[2]) * 4 * h + (y - lo[1]) * 4) * w + (x - lo[0]) * 2;
          for (let a = 0; a < 4; a++, o += (h - 4) * w)
            for (let v = 0; v < 4; v++, o += w) {
              O[o] = B[q++];
              O[o + 1] = B[q++];
            }
        }
        d.queue.writeTexture(
          { texture: tex, origin: [s * nx + lo[0] * 4, lo[1] * 4, lo[2] * 4] },
          O.subarray(0, w * h * dp),
          { bytesPerRow: w * 4, rowsPerImage: h },
          [w * 2, h, dp],
        );
      };
      dustLive = true;
      count('dust', whole - nx * 2 * ny * nz * 2);
      S.stats.dustCpuMB = mb(B.byteLength + O.byteLength);
      return {
        tex,
        fill(a, b) {
          put(a);
          put(b);
        },
        destroy() {
          tex.destroy();
        },
      };
    } catch (e) {
      miss('dust', e);
      return null;
    }
  },
};

S = register({ name: 'vram', alias: '__bv', files, api, start: (S, q) => begin(S, q, 'vram') });
export default S;
