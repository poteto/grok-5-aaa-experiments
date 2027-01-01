//
//
//
//
import { register } from './brisk-trim.js';
//<DEF>
const KEEP = [
  'trainbuf',
  'trainmesh',
  'crowns',
  'crownsnow',
  'flintmean',
  'stamp',
  'flintdetail',
  'land',
  'canopy',
  'range',
  'rangeh',
  'coverbuf',
  'covertmpl',
  'ridge',
  'ledge',
  'flipbook',
  'ascworks',
  'alpsbold',
  'alpshorn',
  'masksbold',
  'maskshorn',
  'grove',
  'second',
  'scratch',
  'wearmemo',
  'water',
  'ledgecut',
  'works',
  'track',
  'lightbin',
  'light',
  'air',
];
const CNT = {
  trainbuf0: 3,
  trainbuf1: 3,
  trainmesh0: 6,
  crownsnow0: 1,
  flintnow0: 2,
  flintnow1: 1,
  stamp0: 4,
  stamp1: 4,
  flintdetail0: 2,
  flintdetail1: 6,
  canopy0: 5,
  canopy1: 5,
  range0: 1,
  covertmpl0: 4,
  ridge0: 2,
  ridge1: 1,
  ridge2: 2,
  ledge0: 1,
  ledge1: 2,
  flipbook0: 9,
  ascworks0: 8,
  alpsbold0: 2,
  alpsbold1: 3,
  alpsbold2: 3,
  alpsbold3: 1,
  alpshorn0: 2,
  alpshorn1: 9,
  alpshorn2: 3,
  alpshorn3: 1,
  masksbold0: 4,
  masksbold1: 3,
  maskshorn0: 4,
  maskshorn1: 3,
  scratch0: 4,
  wearmemo0: 3,
  water0: 2,
  falls0: 4,
  falls1: 5,
  falls2: 5,
  falls3: 5,
  works0: 6,
  works1: 1,
};
const OWN = {};
let learn = null;
//
const clean = (s) => s.replace(/\/\*bk:[^*]*\*\//g, '');
const no = (m) => {
  throw new Error(m);
};
function ed(src, name, orig = src) {
  let q = 0;
  const E = {
    s: src,
    //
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
    tail(b) {
      E.s += '\n' + b + '\n';
      return E;
    },
    //
    n(re, from, to) {
      let t = orig;
      const at = (a) => {
        const i = t.indexOf(a);
        if (i < 0) no('anchor ' + a);
        return i;
      };
      if (to) t = t.slice(0, at(to));
      if (from) t = t.slice(at(from));
      return (clean(t).match(new RegExp(re, 'g')) || []).length;
    },
    //
    is(re, from, to) {
      const n = E.n(re, from, to),
        k = name + q++;
      if (learn) learn[k] = n;
      else if (n !== CNT[k]) no(`${re} x${n}`);
      return E;
    },
    none(re, from, to) {
      const n = E.n(re, from, to);
      if (n) no(`${re} x${n}`);
      return E;
    },
    m(re) {
      const r = re.exec(E.s);
      if (!r) no('no ' + re);
      return r;
    },
  };
  return E;
}
const id = (w) => `(?<![\\w$.])${w}(?![\\w$])`;
const P = 'parts/',
  T = P + 'terrain/';
const ALPS = (k, last) => ({
  id: 'alps' + k,
  f: T + `alps/${k}/index.js`,
  far: [
    [T + `alps/${k}/light.js`, 'd.queue.submit([e.finish()]);'],
    [T + `alps/${k}/light.js`, 'export function bakeLight('],
  ],
  scan: [
    [
      T + 'alps/',
      '\\.(hb|mb|wb)\\b|\\bG\\.M\\b|\\.wear\\b(?!\\w)',
      [
        T + `alps/${k}/index.js`,
        T + `alps/${k}/light.js`,
        T + 'alps/bold/index.js',
        T + 'alps/bold/light.js',
        T + 'alps/horn/index.js',
        T + 'alps/horn/light.js',
        T + 'alps/bold/data.js',
        T + 'alps/horn/data.js',
      ],
    ],
  ],
  go: (E) => {
    const up =
      'for (const G of D.grids) { G.hb = ctx.buffer(G.h, 128); G.mb = ctx.buffer(G.mk, 128); G.wb = ctx.buffer(G.wear, 128); }';
    E.has(up, 'G.own = own; G.mk = mk; G.wear = wear; G.at = sampler(G);').is('bakeLight\\(');
    E.is('\\.(hb|mb|wb)\\b').is('\\.M\\b|\\.wear\\b').is('\\{[^}]*\\bM\\b[^}]*\\} = G');
    E.after(last, ` __bmem.alps('alps${k}', D.grids);`);
  },
});
const MASKS = (k) => ({
  id: 'masks' + k,
  f: T + `alps/${k}/index.js`,
  scan: [[T + 'alps/', '\\.mk\\b', [T + 'alps/bold/index.js', T + 'alps/horn/index.js']]],
  go: (E) => {
    const a =
      'const m = G.mk, o = k * 8, snow = ss(0.47, 0.53, m[o] / 255), scree = m[o + 1] / 255 * (1 - snow), forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);';
    E.has('mk = new Uint8Array(N * 8)', 'G.mk = mk;', 'G.mb = ctx.buffer(G.mk, 128);')
      .is('\\.mk\\b|\\{[^}]*\\bmk\\b')
      .is('\\bm\\[o', a, 'return { forest, rock:')
      .rep(a, a.replace('k * 8', 'k * 3').replace('m[o + 3]', 'm[o + 2]'))
      .before('const tris = ta[0] + tb[0], trisWide = ta[2] + tb[2];', `__bmem.masks('masks${k}', D.grids); `);
  },
});

//
const DEFS = [
  {
    id: 'trainbuf',
    f: P + 'train/index.js',
    go: (E) => {
      E.has(
        `const vb = new Uint8Array(nvx * VSTRIDE),
      ib = new Uint32Array(nix);`,
        'dev.queue.writeBuffer(b, 0, data);\n      return b;\n    };',
      );
      E.is('(?<![\\w$.])vb(?![\\w$])');
      E.is('(?<![\\w$.])ib(?![\\w$])');
      if (E.n('(?<![\\w$.])put(?![\\w$])') !== 3) no('changed');
      E.after('vvb = buf(vb, U.VERTEX);\n    vib = buf(ib, U.INDEX);\n    ', " __bmem.free('trainbuf', vb, ib); ");
    },
  },
  {
    id: 'trainmesh',
    f: P + 'train/index.js',
    go: (E) => {
      E.has(
        'const f = getBuild().p.then((all) => fitFlap(all, cloth.spec));',
        'const startBuild = () => (early ||= { t: performance.now(), p: buildAllVehicles() });',
        'let build = null;',
        'let fitted = ',
      );
      E.is('(?<![\\w$.])meshes(?![\\w$])(?!: \\[\\]|, cloth, \\{ G, made)');
      E.rep('const meshes = await fitted;', 'let meshes = await fitted;');
      E.rep(
        `traceInput: traceSource({
        meshes,
        types: TYPES,
        rig,
        order,
        cloth,
        albedo: lib?.ALBEDO,
        camAt: (t) => shots?.shotCamera?.(t, ctx.train)?.position,
      }),`,
        `traceInput:  __bmem.trace('trainmesh', meshes, m => traceSource({
        meshes : m ,
        types: TYPES,
        rig,
        order,
        cloth,
        albedo: lib?.ALBEDO,
        camAt: (t) => shots?.shotCamera?.(t, ctx.train)?.position,
      }) , () => buildAllVehicles().then(all => fitFlap(all, cloth.spec)).then(all => { all.forEach((t, v) => t.forEach(m => { split && opt.groups ? /*bk:groupMesh(m.mesh%2C%20v)*/(__rg ? __rg.group : groupMesh)(m.mesh, v)/*kb*/ : null; })); return all; }), () => { meshes = build = fitted = null; }, m => m.flat().flatMap(q => [q.mesh.packed, q.mesh.idx.a, q.decals.packed, q.decals.idx.a])) ,`,
      );
    },
  },
  {
    id: 'crowns',
    f: P + 'forest/fir/close/early.js',
    scan: [[P, '\\btakeEarly\\b', [P + 'forest/fir/close/early.js', P + 'forest/fir/close/host.js']]],
    go: (E) => {
      E.has(
        'let A = null;',
        'const st = (A = { map: new Map(), Q, W: [], timer: setTimeout(dropEarly, 90000) });',
        `e.p = new Promise((r) => (e.ok = r));
    st.map.set(e.key, e);`,
        'A.map.delete(k);\n      return e;\n    })',
        `got[i].p.then(
              (x) =>
                x ||
                pool
                  .start([j], true)()`,
      );
      E.tail(
        "__bmem.hold('crowns', () => { if (!A) return; const L = [...A.map.values()].map(e => e.p); A.Q.length = 0; A.map.clear(); __bmem.gone('crowns', L); });",
      );
    },
  },
  {
    id: 'crownsnow',
    of: 'crowns',
    f: P + 'forest/fir/close/host.js',
    go: (E) => {
      E.is('takeEarly\\(');
      E.after('for (const p of S.plans) if (pool) p.wait = takeEarly(p.jobs, pool);', " __bmem.now('crowns');");
    },
  },
  {
    id: 'flintmean',
    of: 'flint',
    f: T + 'flint/shade.js',
    go: (E) => {
      E.has('export function meanAlbedo(sets) {', 'out.mean = meanAlbedo(sets);');
      E.rep(
        'export function meanAlbedo(sets) {',
        `export function meanAlbedo(sets) { return __bmem.mean(sets, __bmean); }
function __bmean(sets) {`,
      );
    },
  },
  {
    id: 'flint',
    need: ['flintmean'],
    far: [
      [
        T + 'flint/render.js',
        "if (at) for (const k of ['col', 'lit', 'nrm', 'aux']) if (at[k]) { T[k] = tex(at[k], at.w, at.h, k); tk += T[k].key; }",
      ],
      [T + 'flint/seat.js', 'P = simplify({ ...P, uv: null, atlas: null },'],
      [T + 'flint/index.js', 'ctx.flint = { sets, headroom, D: H ? H.sets : [], H, state,'],
    ],
    scan: [
      ['', '(ctx|c|C)\\??\\.flint\\b', [T + 'flint/index.js', T + 'ascent/index.js', T + 'shelf/rock.js']],
      [T + 'flint/', '\\.atlas\\b', null, 1],
    ],
  },
  {
    id: 'flintnow',
    of: 'flint',
    need: ['flint'],
    f: T + 'flint/index.js',
    go: (E) => {
      E.has('RS?.update(all, H);', "RS = state.shade = await (await import('./shade.js')).rockShade(ctx, sets, H);")
        .is('drawSets\\(')
        .is('rockShade\\(')
        .after('Object.assign(ctx.flint, { sets: all, D: H ? H.sets : [], H });', ' if (RS) __bmem.flint(ctx);')
        .after("if (!late) console.log('flint: ' + JSON.stringify(stats()));", ' if (!late) __bmem.flint(ctx);');
    },
  },
  {
    id: 'flintattr',
    need: ['flint'],
    far: [
      [T + 'flint/seat.js', 'P = simplify({ ...P, uv: null, atlas: null },'],
      [
        T + 'flint/seat.js',
        'meshes.push({ positions: P.pos, normals: P.nrm, indices: P.idx, albedo: alb, rough: 0.85 });',
      ],
      [T + 'flint/render.js', 'P.bent || (g.ao & 4) ? 1 : 0, g.vOut,'],
      [
        T + 'flint/render.js',
        "const extra = tx.map((t, i) => { const x = mipTexture(d, t.w, t.h, t.data, 'flintx' + i,",
      ],
      [T + 'flint/look.js', 'export const lookFor = (L, P) => P.look ? { ...L, ...P.look } : L;'],
      [T + 'flint/kit.js', 'const uvK = P.uv && P.atlas ? 64 : 0;'],
    ],
    scan: [
      [T + 'flint/', '\\.(was|wasI|bent|textures)\\b', null, 1],
      [T + 'flint/', '\\.(uv|lit|aux)\\b', null, 1],
      ['', '\\.wasI\\b', [T + 'flint/world.js', T + 'flint/render.js']],
    ],
  },
  {
    id: 'flintmesh',
    need: ['flintattr'],
    far: [
      [
        T + 'flint/seat.js',
        `export function bakeMeshes(sets, maxTris = 120000) {
  const list = []; let total = 0;
  const rock = sets.some(s => s.role === 'close' || s.role === 'wall');
  for (const s of sets) {
    const dressing = rock && s.role === 'free';
    const far = s.pieces.some(P => P.shots && !P.shots.includes(5));
    for (const P of s.pieces) { if (P.cast === false) continue; if (dressing && P.shots && P.shots.every(q => q === 5)) continue; if (far && P.shots && P.shots.length === 1 && P.shots[0] === 5) continue; list.push(P);`,
      ],
      [T + 'flint/shade.js', 'const b = P.box || bounds(P.pos);'],
      [T + 'flint/index.js', '...bakeMeshes(st.sets)]'],
      [T + 'flint/index.js', 'RS?.update(all, H);'],
    ],
    scan: [
      [T + 'flint/', '\\bbakeMeshes\\b|\\.pieces\\b', null, 1],
      [T + 'flint/', '\\b(P|P0|p)\\.(pos|idx|nrm|col)\\b', null, 1],
      [
        '',
        'flint/(?!light|detail|gpu)[\\w/]+\\.js[\'"]',
        [T + 'index.js', P + 'cover/index.js', T + 'shelf/rock.js', T + 'flint/set.js'],
      ],
    ],
  },
  {
    id: 'flintmesh2',
    of: 'flintmesh',
    need: ['flintmesh'],
    far: [
      [T + 'flint/set.js', "{ name: 'shelfrock', load: () => import('../ascent/index.js') }"],
      [T + 'ascent/index.js', 'held = { cover, Z, ms:'],
    ],
    scan: [
      ['', 'terrain/ascent/', []],
      [T, 'ascent/(index|codec|loose)\\.js', [T + 'index.js', T + 'flint/set.js']],
      [T + 'ascent/', '\\b(bakeInput|traceInput|held)\\b', null, 1],
    ],
  },
  {
    id: 'stamp',
    f: T + 'flint/render.js',
    far: [
      [T + 'flint/gpu.js', 'if (on === cur || !L.length) return; cur = on;'],
      [T + 'flint/gpu.js', 'trash.push(keep, ub, ob);'],
    ],
    go: (E) => {
      E.has('trash.push(D5[0].vb, D5[0].ib);');
      E.is('(?<![\\w$.])stamp(?![\\w$])');
      E.is('(?<![\\w$.])D5(?![\\w$])');
      E.rep(
        'stamp = shadowStamp(d, E.smTex, [E.sm[0].m, E.sm[1].m], D5, union(C5.map((g) => g.box)), 12, trash);',
        " { const __t = []; stamp = shadowStamp(d, E.smTex, [E.sm[0].m, E.sm[1].m], D5, union(C5.map((g) => g.box)), 12,  __t); trash.push(...__t); stamp = __bmem.spent('stamp', stamp, [D5[0].vb, D5[0].ib, ...__t]); } ",
      );
      E.has('if (stamp) stamp(true);');
    },
  },
  {
    id: 'flintdetail',
    f: T + 'flint/detail.js',
    scan: [
      [
        '',
        '\\bbuildDetail\\b',
        [T + 'flint/detail.js', T + 'flint/detailworker.js', P + 'water/detail.js', P + 'water/jobs.js'],
      ],
    ],
    go: (E) => {
      E.has(
        'let built = null;',
        'if (built) return built;',
        'let t = perDev.get(d);\n  if (t) return t;',
        `const B = buildDetail(),
    tex = mipTexture(d, B.n, B.n, B.data, 'flint-detail', 'lin', B.layers);
  flush(d);`,
      );
      E.is('buildDetail\\(');
      E.is('(?<![\\w$.])built(?![\\w$])');
      E.after('perDev.set(d, t);', " if (__bmem.drop('flintdetail', built)) built = null;");
    },
  },
  {
    id: 'land',
    f: T + 'land.js',
    far: [
      [
        'core/engine.js',
        'new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); return b;',
      ],
    ],
    go: (E) => {
      E.has(
        'const V = new Float32Array(maxV * 3);',
        `const vb = ctx.buffer(V.subarray(0, nv * 3), 32),
    ib = ctx.buffer(new Uint32Array(idx), 16);`,
      );
      E.none('(?<![\\w$.])V(?![\\w$])', 'ib = ctx.buffer(new Uint32Array(idx), 16);');
      E.after(
        `const vb = ctx.buffer(V.subarray(0, nv * 3), 32),
    ib = ctx.buffer(new Uint32Array(idx), 16);
  `,
        " __bmem.free('land', V); __bmem.empty('land', idx); ",
      );
      E.has('const idx = shared,\n    chunks = [];');
      E.none('(?<![\\w$.])(idx|shared)(?![\\w$])', 'const detailPx = ');
    },
  },
  {
    id: 'canopy',
    f: T + 'land.js',
    far: [
      [
        T + 'canopyfloor.js',
        'return { blank: [blank, blank, calm ? calm.mask : blank], geo: calm?.geo || g.geo, fill: (maps, write) => { if (maps) write([up(maps.inner), up(maps.outer)]); } };',
      ],
    ],
    go: (E) => {
      E.has(`if (cfl) {
    layers.push(...cfl.blank);
    layers[0] = cfl.geo;
  }`);
      E.is('(?<![\\w$.])cfl(?![\\w$])');
      E.is('(?<![\\w$.])layers(?![\\w$])');
      E.before('land.drawMs = performance.now() - t0;', "__bmem.cut('canopy', cfl, 'blank', 'geo'); ");
    },
  },
  {
    id: 'range',
    f: T + 'land.js',
    far: [
      [
        T + 'range/gpu.js',
        "const maps = upload(device, 'rgMaps', F.nx, [F.m0, F.m1, F.g0, F.g1, M.m0, M.m1, M.g0, M.g1, F.g2], 6);",
      ],
      [T + 'range/gpu.js', '(_, l) => D.px.subarray(l * sz, (l + 1) * sz)'],
      [
        T + 'index.js',
        'const l = (await drawLand(withFarAir(ctx), farHost.land(ctx, await buildSummit(ctx, land, summit)),',
      ],
    ],
    scan: [
      [
        '',
        '\\brangeBindEntries\\b|\\bland\\??\\.range\\b|\\brangeQuery\\b',
        [
          T + 'land.js',
          T + 'range/gpu.js',
          T + 'range/summit.js',
          T + 'range/query.js',
          T + 'gen.js',
          T + 'alps/horn/index.js',
          T + 'alps/bold/index.js',
        ],
      ],
      ['', '\\bdrawLand\\(', [T + 'land.js', T + 'index.js', T + 'chasm-land-draw.js', T + 'ledge/index.js']],
    ],
    go: (E) => {
      E.has('rangeBindEntries(d, land.range)');
      E.is('rangeBindEntries\\(');
      E.before('land.drawMs = performance.now() - t0;', '__bmem.range(land.range); ');
    },
  },
  {
    id: 'rangeh',
    need: ['range'],
    far: [[T + 'gen.js', 'const Q = rangeQuery(R), range = (x, z) => Q.heightAt(-x / SH, z / SH) * SV;']],
    scan: [
      [
        '',
        '\\.range\\??\\.(far|mid|tile)|\\b(far|mid)\\.h\\b|\\{[^}]*\\brange\\b[^}]*\\}\\s*=\\s*(land|L)\\b',
        null,
        1,
      ],
      [T, '\\btile2\\b', null, 1],
    ],
  },
  {
    id: 'coverbuf',
    f: P + 'cover/render.js',
    go: (E) => {
      E.has(
        `const va = new Float32Array((tmpl.va.length / 12) * 16),
    vu = new Uint32Array(va.buffer),`,
        'const vb = ctx.buffer(va, 32);',
      );
      E.none('(?<![\\w$.])v[au](?![\\w$])', 'const charC = ');
      E.after('const vb = ctx.buffer(va, 32);', " __bmem.free('coverbuf', va);");
    },
  },
  {
    id: 'covertmpl',
    f: P + 'cover/index.js',
    far: [
      [P + 'cover/render.js', 'return { T, va, ia, ra };'],
      [P + 'cover/render.js', 'const va = new Float32Array(nv * 12), ia = new Uint32Array(ni);'],
    ],
    scan: [
      [P + 'cover/', '\\btmpl\\.(va|ia|ra)\\b', null, 1],
      [P + 'cover/', '\\b(buildTemplates|makeRenderer)\\(', [P + 'cover/index.js', P + 'cover/render.js']],
    ],
    go: (E) => {
      E.has(
        'let tmpl = null,\n      drape = null;',
        'const getTmpl = () => (tmpl ||= buildTemplates(ctx));',
        'traceMeshes(C, P, getTmpl(), pal, M, t ?? 0)',
      );
      E.is('(?<![\\w$.])tmpl(?![\\w$])', 'let tmpl = null,\n      drape = null;');
      E.before('const traceInput = (t) => {', ' let __bt0 = 0; ');
      E.after('const traceInput = (t) => {\n      ', ' __bt0 = 1; ');
      E.after(
        'ctx.cover.swayAt = wind.sway;',
        " if (tmpl && !__bt0 && __bmem.free('covertmpl', tmpl.va, tmpl.ia, tmpl.ra)) tmpl = null;",
      );
    },
  },
  {
    id: 'ridge',
    f: T + 'farcliff/ridge/index.js',
    go: (E) => {
      E.has(
        'const at = packAtlas(list);',
        'at.L.forEach((px, l) => {',
        '[r.A, r.Bm].forEach((src, l) => {',
        'list = list.map((S, i) => ({ ...res[i], C: wrapChart(S, data[i]) }));',
      );
      E.is('\\.Bm\\b|\\br\\.A\\b');
      E.is('at\\.L\\b');
      E.is('packAtlas\\(');
      E.none('\\bres\\b', 'const t1 = performance.now();');
      E.after(
        `if (m < mips - 1) {
          a = halve(a, w, h);
          w >>= 1;
          h >>= 1;
        }
      }
    });
    `,
        " __bmem.free('ridge', at.L, ...list.flatMap(r => [r.A, r.Bm])); ",
      );
    },
  },
  {
    id: 'ledge',
    f: T + 'ledge/mat.js',
    go: (E) => {
      E.has(
        'const pre = preMat();\n  early = null;',
        'const job = pre.job\n    .then((L) => {',
        'return (early = st);',
      );
      E.is('pre\\.job');
      E.is('preMat\\(\\)');
      E.after('}),\n        ),\n      );\n      ', " __bmem.free('ledge', L.flat(3)); ");
    },
  },
  {
    id: 'flipbook',
    f: P + 'fx/billow-breath.js',
    far: [[P + 'fx/index.js', 'J = inst.jets = mkJ(W, steam, noise, R.share);']],
    scan: [['', 'makeBreathRenderer|billow-breath\\.js', [P + 'fx/index.js', P + 'fx/billow-breath.js']]],
    go: (E) => {
      E.is('(?<![\\w$.])raw(?![\\w$])', 'const raw = await asset;');
      E.rep('const raw = await asset;', 'let raw = await asset;');
      E.after(
        `atlas = flipTexture(d, new Uint8Array(raw.buffer || raw, raw.byteOffset || 0, raw.byteLength));
      }
    `,
        " if (__bmem.free('flipbook', raw)) raw = null; ",
      );
    },
  },
  {
    id: 'ascworks',
    f: P + 'works/ascent/draw.js',
    far: [
      [P + 'works/ascent/index.js', 'const A = W.ascent = C.finish();'],
      [P + 'works/ascent/index.js', 'const d = ctx.ascentWorks = drawWorks(ctx, A, B.P.lib.matWGSL(ctx, []));'],
      [P + 'works/ascent/ctx.js', 'return { g, annex, ranges: C.ranges, field: F, table:'],
    ],
    scan: [
      [P + 'works/', '\\bW\\.ascent\\b|drawWorks\\(', [P + 'works/ascent/index.js', P + 'works/ascent/draw.js']],
      [P + 'works/ascent/', '\\.field\\.(f|data|finish)\\b|\\bA\\.(g|field)\\b', [P + 'works/ascent/draw.js']],
    ],
    go: (E) => {
      E.has(
        'const dev = ctx.device,\n    g = A.g,',
        'const F = A.field,\n    Tb = A.table;',
        'dev.queue.writeTexture({ texture: ft }, F.data,',
        `const vb = ctx.buffer(g.V.out(), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(g.I.out(), GPUBufferUsage.INDEX);`,
      );
      E.is('\\b(g\\.[VI]|F\\.data|F\\.f|A\\.g|A\\.field|c\\.b)\\b');
      E.after(
        `const vb = ctx.buffer(g.V.out(), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(g.I.out(), GPUBufferUsage.INDEX);
  `,
        " __bmem.free('ascworks', F.f, F.data, g.V.a, g.I.a, ...chunks.map(c => c.b.a)); ",
      );
    },
  },
  {
    ...ALPS('bold', 'far.maps = bakeLight(ctx, far, hero, D.sun, pipe, mip);'),
    go: (E) => {
      E.has(
        `for (const G of D.grids) {
      G.hb = ctx.buffer(G.h, 128);
      G.mb = ctx.buffer(G.mk, 128);
      G.wb = ctx.buffer(G.wear, 128);
    }`,
        `G.own = own;
  G.mk = mk;
  G.wear = wear;
  G.at = sampler(G);`,
      );
      E.is('bakeLight\\(');
      E.is('\\.(hb|mb|wb)\\b');
      E.is('\\.M\\b|\\.wear\\b');
      E.is('\\{[^}]*\\bM\\b[^}]*\\} = G');
      E.after('far.maps = bakeLight(ctx, far, hero, D.sun, pipe, mip);', " __bmem.alps('alpsbold', D.grids);");
    },
  },
  {
    ...ALPS('horn', 'far.maps = bakeLight(ctx, far, far.hb, far.mb, hero.hb, pipes[2], pipes[0]);'),
    go: (E) => {
      E.has(
        `for (const G of D.grids) {
      G.hb = ctx.buffer(G.h, 128);
      G.mb = ctx.buffer(G.mk, 128);
      G.wb = ctx.buffer(G.wear, 128);
    }`,
        `G.own = own;
  G.mk = mk;
  G.wear = wear;
  G.at = sampler(G);`,
      );
      E.is('bakeLight\\(');
      E.is('\\.(hb|mb|wb)\\b');
      E.is('\\.M\\b|\\.wear\\b');
      E.is('\\{[^}]*\\bM\\b[^}]*\\} = G');
      E.after(
        'far.maps = bakeLight(ctx, far, far.hb, far.mb, hero.hb, pipes[2], pipes[0]);',
        " __bmem.alps('alpshorn', D.grids);",
      );
    },
  },
  {
    ...MASKS('bold'),
    go: (E) => {
      E.has('mk = new Uint8Array(N * 8)', 'G.mk = mk;', 'G.mb = ctx.buffer(G.mk, 128);');
      E.is('\\.mk\\b|\\{[^}]*\\bmk\\b');
      E.is(
        '\\bm\\[o',
        `const m = G.mk,
          o = k * 8,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);`,
        'return { forest, rock:',
      );
      E.rep(
        `const m = G.mk,
          o = k * 8,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);`,
        `const m = G.mk,
          o = k *  3 ,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o +  2 ] / 255, 0) * (1 - snow);`,
      );
      E.before('const tris = ta[0] + tb[0],\n      trisWide = ta[2] + tb[2];', " __bmem.masks('masksbold', D.grids); ");
    },
  },
  {
    ...MASKS('horn'),
    go: (E) => {
      E.has('mk = new Uint8Array(N * 8)', 'G.mk = mk;', 'G.mb = ctx.buffer(G.mk, 128);');
      E.is('\\.mk\\b|\\{[^}]*\\bmk\\b');
      E.is(
        '\\bm\\[o',
        `const m = G.mk,
          o = k * 8,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);`,
        'return { forest, rock:',
      );
      E.rep(
        `const m = G.mk,
          o = k * 8,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o + 3] / 255, 0) * (1 - snow);`,
        `const m = G.mk,
          o = k *  3 ,
          snow = ss(0.47, 0.53, m[o] / 255),
          scree = (m[o + 1] / 255) * (1 - snow),
          forest = Math.max(m[o +  2 ] / 255, 0) * (1 - snow);`,
      );
      E.before('const tris = ta[0] + tb[0],\n      trisWide = ta[2] + tb[2];', " __bmem.masks('maskshorn', D.grids); ");
    },
  },
  {
    id: 'grove',
    f: P + 'forest/trees/grove/index.js',
    go: (E) => {
      E.has(
        'const E = new Uint32Array(NL * NS * SW);',
        'bufE = ctx.buffer(E, U.STORAGE),',
        'MB: (E.byteLength + F.byteLength + N * 100) / 1e6,',
      );
      E.none('(?<![\\w$.])E(?![\\w$])', 'const idx = [],\n    meshes = MESH.map(');
      E.before('const idx = [],\n    meshes = MESH.map(', " __bmem.free('grove', E); ");
    },
  },
  {
    id: 'second',
    f: P + 'forest/trees/second.js',
    go: (E) => {
      E.has(
        `const eb = new ArrayBuffer(SPECS.length * NSPR * 48),
    ef = new Float32Array(eb),
    eu = new Uint32Array(eb);`,
        'bufE = ctx.buffer(eu, U.STORAGE);',
      );
      E.none('(?<![\\w$.])(eb|ef|eu)(?![\\w$])', 'ctx.treeStats.second = stats;');
      E.after('ctx.treeStats.second = stats;', " __bmem.free('second', eb);");
    },
  },
  {
    id: 'scratch',
    f: P + 'forest/fir/close/dense.js',
    go: (E) => {
      E.has(
        'const SCR = {};',
        `export const scratch = (k, n) => {
  const a = (SCR[k] ||= new Float32Array(n));
  a.fill(0);
  return a;
};`,
      );
      E.is('(?<![\\w$.])SCR(?![\\w$])');
      E.tail("__bmem.hold('scratch', () => __bmem.empty('scratch', SCR));");
    },
  },
  {
    id: 'wearmemo',
    f: P + 'cover/wear/index.js',
    go: (E) => {
      E.has(`const MEMO = new Map(),
  memo = (key, f) => {
    let m = MEMO.get(key);
    if (!m) MEMO.set(key, (m = f()));
    return m;
  };`);
      E.is('(?<![\\w$.])MEMO(?![\\w$])');
      E.tail("__bmem.hold('wearmemo', () => __bmem.empty('wearmemo', MEMO));");
    },
  },
  {
    id: 'water',
    f: P + 'water/index.js',
    scan: [[P + 'water/', '\\bB\\.layers\\b', null, 1]],
    go: (E) => {
      E.has(
        'B.layers.forEach((l, i) => put(field, l, C.NX, C.NZ, i));',
        'return { V: W, I: out.slice(0, w) };',
        'await cw?.build(C, B, det);',
      );
      E.is('\\bB\\.layers\\b');
      E.none('(?<![\\w$.])det(?![\\w$])|\\bB\\.layers\\b', 'const env = tex(48, 64, 1);');
      E.none('T_\\.', 'const L_ = T_ && view.own;');
      E.after(
        'det.forEach((ms, i) => ms.forEach((m, k) => put(detail, m, DN >> k, DN >> k, i, k)));',
        " __bmem.free('water', B.layers, det.flat());",
      );
      E.after(
        `tv = T_ ? buf(T_.V, 32) : null,
      ti = T_ ? buf(T_.I, 16) : null;
    `,
        " if (T_) __bmem.free('water', T_.V, T_.I); ",
      );
    },
  },
  {
    id: 'falls',
    f: P + 'water/chasm-water.js',
    scan: [['', '\\bchasmWater\\(', [P + 'water/index.js', P + 'water/chasm-water.js']]],
    go: (E) => {
      const a =
          'const vb = buf(G.V, 32), ib = buf(G.I, 16), svb = buf(G.SV, 32), sib = buf(G.SI, 16), pb = buf(G.P, 32);',
        z = 'const NM = mistCount(plans)';
      E.has(
        a,
        'o[k] = { ...H[k], data: new Uint8Array(buf, 4 + hl + H[k].off, H[k].len) };',
        'Object.assign(api, { falls, G, D, C, B });',
        'const { G, D, falls, C, n } = api;',
      )
        .none(id('(D|SH|MS)') + '|api\\.(mips|D|G)\\b|\\bG\\.(S?V)\\b', z)
        .is('api\\.(mips|D|G)\\b')
        .is('\\bG\\.(I|SI|P)\\.length\\b', z)
        .is('\\bG\\.', z)
        .is(id('G'), z)
        .after(a, ' __bmem.falls(api, G, D);');
    },
  },
  {
    id: 'ledgemesh',
    f: T + 'ledge/index.js',
    far: [
      [T + 'ledge/dress.js', 'const Q=D.Q=survey(G),'],
      [T + 'ledge/mat.js', 'FR = frames(sun, G);'],
    ],
    scan: [
      [
        '',
        '\\b(G|L|LG|ledge)\\??\\.mesh\\b|\\bmesh\\??\\.(vb|ib2?)\\b',
        [
          T + 'ledge/index.js',
          T + 'ledge/mat.js',
          T + 'ledge/build.js',
          T + 'ledge/worker.js',
          T + 'ledge/dress-place.js',
          T + 'ledge/draw.js',
          T + 'chasm-land-draw.js',
          T + 'alps/horn/index.js',
          T + 'alps/bold/index.js',
        ],
      ],
      [T, '\\b(survey|frames|drawRock|buildDress)\\(', null, 1],
    ],
    go: (E) => {
      E.has('const G = { site, form, mesh, top, has,', 'dress = await m.buildDress(ctx, G);').after(
        'stats.late = now() - t2 | 0;',
        " __bmem.free('ledgemesh', mesh.vb, mesh.ib, mesh.ib2);",
      );
    },
  },
  {
    id: 'ledgecut',
    f: T + 'chasm-land-draw.js',
    go: (E) => {
      E.has(
        `const vb = ctx.buffer(new Uint8Array(W.vb), 32),
    ib = ctx.buffer(IB, 16);`,
        'return { out, C };',
      );
      E.none('\\b[AB]\\.out\\b|(?<![\\w$.])IB(?![\\w$])', 'const bind = D.bindWith(ctx, G,');
      E.after(
        `const vb = ctx.buffer(new Uint8Array(W.vb), 32),
    ib = ctx.buffer(IB, 16);
  `,
        " __bmem.free('ledgecut', IB, A.out, B?.out); ",
      );
    },
  },
  {
    id: 'works',
    f: P + 'works/render.js',
    far: [
      [P + 'works/shapes.js', 'const v = new Float32Array(nv * 16), i = new Uint32Array(ni);'],
      [P + 'works/shapes.js', 'return { v, i, ranges };'],
    ],
    scan: [
      [P + 'works/', '\\b(wx|W|B|traced)\\??\\.atlas\\b|\\{[^}]*\\batlas\\b[^}]*\\} *=', null, 1],
      ['', '\\bbuildRenderer\\(', [P + 'works/index.js', P + 'works/render.js']],
    ],
    go: (E) => {
      E.has(
        `const vb = buffer(dev, VB, GPUBufferUsage.VERTEX, 'works.vb'),
    ib = buffer(dev, IB, GPUBufferUsage.INDEX, 'works.ib');`,
        'b.unmap();\n  return b;\n};',
      );
      E.is('\\bT\\.[vi]\\b');
      E.is('wx\\.atlas');
      E.none('(?<![\\w$.])(VB|IB)(?![\\w$])', 'ubuf[9] = 1024;');
      E.after(
        'dev.queue.writeTexture({ texture: atex }, wx.atlas, { bytesPerRow: 4096 }, [1024, wx.h]);',
        " __bmem.free('works', wx.atlas, T.v, T.i, VB, IB);",
      );
    },
  },
  {
    id: 'track',
    f: P + 'works/wear/draw.js',
    far: [
      [P + 'works/wear/geo.js', 'const G = new Geo(), T = {};'],
      [P + 'works/wear/geo.js', 'constructor() { this.v = []; this.i = []; this.n = 0; }'],
    ],
    go: (E) => {
      E.has(`const vb = ctx.buffer(new Float32Array(G.v), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(new Uint32Array(G.i), GPUBufferUsage.INDEX);`);
      E.none('(?<![\\w$.])(G|tpl)(?![\\w$])', 'const smp = dev.createSampler(');
      E.after(
        `const vb = ctx.buffer(new Float32Array(G.v), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(new Uint32Array(G.i), GPUBufferUsage.INDEX);
  `,
        " __bmem.empty('track', G.v); __bmem.empty('track', G.i); ",
      );
    },
  },
];
function rewrite(D, s, o) {
  const E = ed(s, D.id, o);
  D.go(E);
  return E.s;
}
//</DEF>

let S,
  skip = null;
const held = new Map(),
  means = new WeakMap(),
  freed = new WeakSet();
const on = (k) => !!S.on && !(skip && skip.test(k));
const has = (k) => !KEEP || KEEP.includes(k);
const mb = (v) => Math.round(v / 1e5) / 10;
const tot = { cpu: {}, gpu: {}, peak: {} };
function count(kind, k, n) {
  if (!(n > 0)) return;
  tot[kind][k] = (tot[kind][k] || 0) + n;
  S.stats[kind][k] = mb(tot[kind][k]);
  let t = 0;
  for (const q in tot[kind]) t += tot[kind][q];
  S.stats[kind + 'MB'] = mb(t);
}
const bufOf = (v) => (v instanceof ArrayBuffer ? v : ArrayBuffer.isView(v) ? v.buffer : null);
//
function size(v, seen = new Set(), d = 0) {
  if (!v || typeof v !== 'object' || d > 7 || seen.has(v)) return 0;
  const b = bufOf(v);
  if (b) {
    if (seen.has(b)) return 0;
    seen.add(b);
    return b.byteLength;
  }
  seen.add(v);
  let n = 0;
  if (v instanceof Map || v instanceof Set) {
    for (const x of v.values()) n += size(x, seen, d + 1);
    return n;
  }
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length && i < 5000; i++) n += size(v[i], seen, d + 1);
    return n;
  }
  if (v instanceof Node || (typeof GPUBuffer !== 'undefined' && v instanceof GPUBuffer)) return 0;
  for (const k of Object.keys(v)) {
    const p = Object.getOwnPropertyDescriptor(v, k);
    if (p && p.value && typeof p.value === 'object') n += size(p.value, seen, d + 1);
  }
  return n;
}
const safe =
  (f) =>
  (...a) => {
    try {
      return f(...a);
    } catch (e) {
      (S.stats.err ||= []).push(String(e?.message || e));
    }
  };
const detach = (b) => {
  if (b.transfer) b.transfer(0);
  else structuredClone(b, { transfer: [b] });
};

const api = {
  //
  free: safe((k, ...L) => {
    if (!on(k)) return 0;
    const B = new Map();
    for (const v of L.flat()) {
      const b = bufOf(v);
      if (!b || !(b instanceof ArrayBuffer) || !b.byteLength) continue;
      let e = B.get(b);
      if (!e) B.set(b, (e = new Map()));
      e.set(v.byteOffset || 0, Math.max(e.get(v.byteOffset || 0) || 0, v.byteLength));
    }
    let n = 0;
    for (const [b, e] of B) {
      let c = 0;
      for (const x of e.values()) c += x;
      if (c < b.byteLength * 0.9) continue;
      n += b.byteLength;
      detach(b);
    }
    if (n) {
      count('cpu', k, n);
      S.use(k);
    }
    return n;
  }),
  //
  drop: safe((k, v) => {
    if (!on(k) || !v) return false;
    count('cpu', k, size(v));
    S.use(k);
    return true;
  }),
  cut: safe((k, o, ...ks) => {
    if (!o || !on(k)) return;
    count('cpu', k, size(ks.map((q) => o[q])));
    for (const q of ks) o[q] = null;
    S.use(k);
  }),
  gone: safe((k, L) => {
    if (!L.length) return;
    S.use(k);
    Promise.all(L).then(
      safe((r) => {
        const A = r.filter((x) => x?.buf && x.mips).flatMap((x) => [x.buf, ...x.mips]);
        if (!api.free(k, A)) count('cpu', k, size(r));
      }),
      () => {},
    );
  }),
  //
  empty: safe((k, o) => {
    if (!o || !on(k)) return;
    if (Array.isArray(o)) {
      count('cpu', k, o.length * 8);
      o.length = 0;
    } else if (o instanceof Map) {
      let n = size(o);
      for (const m of o.values()) for (const q in m) if (Array.isArray(m[q])) n += m[q].length * 8;
      count('cpu', k, n);
      o.clear();
    } else {
      count('cpu', k, size(o));
      for (const q in o) delete o[q];
    }
    S.use(k);
  }),
  //
  stream: safe((dev, keep, vb, ni, U) => {
    if (!on('trainbuf') || !on('trainstream')) return null;
    const mk = (n, u) => keep(dev.createBuffer({ size: Math.max(16, (n + 3) & ~3), usage: u | U.COPY_DST }));
    const V = mk(vb, U.VERTEX),
      I = mk(ni * 4, U.INDEX),
      tmp = new Uint32Array(1 << 18);
    count('cpu', 'trainbuf', vb + ni * 4);
    S.use('trainbuf');
    return {
      vb: V,
      ib: I,
      put(g, vo, io, st) {
        if (g.packed.byteLength) dev.queue.writeBuffer(V, vo * st, g.packed);
        const A = g.idx.a,
          n = g.idx.n;
        for (let s = 0; s < n; s += tmp.length) {
          const m = Math.min(tmp.length, n - s);
          for (let i = 0; i < m; i++) tmp[i] = A[s + i] + vo;
          dev.queue.writeBuffer(I, (io + s) * 4, tmp.subarray(0, m));
        }
      },
    };
  }),
  //
  spent(k, f, L) {
    if (!on(k)) return f;
    let done = false;
    return (on_) => {
      if (done) return;
      f(on_);
      if (on_) {
        done = true;
        api.kill(k, L);
      }
    };
  },
  kill: safe((k, L) => {
    if (!on(k)) return;
    for (const o of L) {
      if (!o) continue;
      count('gpu', k, o.size ?? o.width * o.height * 4);
      o.destroy();
    }
    S.use(k);
  }),
  hold(k, f) {
    if (on(k)) held.set(k, f);
  },
  now: safe((k) => {
    const f = held.get(k);
    if (f) {
      held.delete(k);
      f();
    }
  }),

  //
  trace(k, data, make, again, clear, own) {
    if (!on(k)) return make(data);
    let n = 0;
    try {
      n = own ? api.free(k, own(data)) : 0;
    } catch {}
    if (!n) {
      count('cpu', k, size(data));
      S.use(k);
    }
    data = null;
    clear();
    let p = null;
    return async function traceInput(t) {
      p ||= Promise.resolve().then(again).then(make);
      return (await p)(t);
    };
  },
  mean(sets, f) {
    if (!on('flint')) return f(sets);
    if (freed.has(sets)) return means.get(sets).slice();
    const r = f(sets);
    means.set(sets, r.slice());
    return r;
  },
  flint: safe((ctx) => {
    const F = ctx.flint;
    if (!F?.H || !Array.isArray(F.sets) || globalThis.flintRec || !on('flint') || freed.has(F.sets)) return;
    if (F.state?.late && !F.state.late.done) return;
    if (F.state?.shade && !means.has(F.sets)) return;
    freed.add(F.sets);
    const L = [],
      keep = new Set();
    for (const s of F.sets)
      for (const p of s.pieces || []) {
        for (const q in p) {
          const b = bufOf(p[q]);
          if (b) keep.add(b);
        }
        if (p.atlas) for (const q of ['col', 'lit', 'nrm', 'aux']) if (p.atlas[q]) L.push(p.atlas[q]);
      }
    api.free(
      'flint',
      L.filter((v) => !keep.has(bufOf(v))),
    );
    if (!has('flintattr') || !on('flintattr')) return;
    //
    const X = ['was', 'wasI', 'uv', 'lit', 'aux', 'bent'],
      A = [],
      hold = new Set();
    const sets = [F.sets, F.state?.split?.near, F.state?.split?.far];
    for (const S_ of sets)
      if (Array.isArray(S_))
        for (const s of S_) {
          for (const q in s.cover || {}) hold.add(bufOf(s.cover[q]));
          for (const p of s.pieces || [])
            for (const q in p) {
              const b = bufOf(p[q]);
              if (b && !X.includes(q)) hold.add(b);
            }
        }
    for (const s of F.sets) {
      for (const p of s.pieces || []) for (const q of X) if (p[q]) A.push(p[q]);
      for (const t of s.textures || []) if (t?.data) A.push(t.data);
    }
    api.free(
      'flintattr',
      A.filter((v) => !hold.has(bufOf(v))),
    );
    if (!has('flintmesh') || !on('flintmesh') || F.sets.some((s) => s.rockShade)) return;
    //
    const G = ['pos', 'nrm', 'idx', 'col'],
      own = ['chisel', 'wall', 'dress', 'talus'],
      baked = new Set(),
      live = new Set(),
      stay = new Set(),
      M = [];
    if (has('flintmesh2')) own.push('shelfrock');
    const rock = F.sets.some((s) => s.role === 'close' || s.role === 'wall');
    for (const s of F.sets) {
      const dressing = rock && s.role === 'free',
        far = s.pieces.some((p) => p.shots && !p.shots.includes(5));
      for (const p of s.pieces) {
        live.add(p);
        if (
          p.cast === false ||
          (dressing && p.shots && p.shots.every((q) => q === 5)) ||
          (far && p.shots && p.shots.length === 1 && p.shots[0] === 5)
        )
          continue;
        baked.add(p);
      }
    }
    for (const S_ of sets)
      if (Array.isArray(S_))
        for (const s of S_) {
          for (const q in s.cover || {}) stay.add(bufOf(s.cover[q]));
          for (const q in s) stay.add(bufOf(s[q]));
          for (const p of s.pieces || []) {
            //
            const go = own.includes(s.owner) && !baked.has(p) && (p.box || !live.has(p));
            for (const q in p) {
              const b = bufOf(p[q]);
              if (!b) continue;
              if (go && G.includes(q)) M.push(p[q]);
              else stay.add(b);
            }
          }
        }
    api.free(
      'flintmesh',
      M.filter((v) => !stay.has(bufOf(v))),
    );
  }),
  range: safe((R) => {
    const F = R.far,
      M = R.mid;
    api.free('range', F.m0, F.m1, F.g0, F.g1, M.m0, M.m1, M.g0, M.g1, F.g2, R.detail.px);
    if (has('rangeh')) api.free('rangeh', F.h, M.h, R.tile, R.tile2);
  }),
  //
  masks(k, grids) {
    let n = 0;
    for (const G of grids) {
      const m = G.mk,
        c = m.length >> 3,
        o = new Uint8Array(c * 3);
      for (let i = 0, j = 0, q = 0; i < c; i++, j += 8, q += 3) {
        o[q] = m[j];
        o[q + 1] = m[j + 1];
        o[q + 2] = m[j + 3];
      }
      G.mk = o;
      n += m.length - o.length;
      if (m.byteLength === m.buffer.byteLength) detach(m.buffer);
    }
    count('cpu', k, n);
    S.use(k);
  },
  falls: safe((api_, G, D) => {
    if (!on('falls')) return;
    const L = [G.I, G.SI, G.P];
    //
    for (const q of ['I', 'SI', 'P']) G[q] = { length: G[q].length };
    api.free(
      'falls',
      Object.values(D).map((o) => o.data),
      api_.mips.flat(),
      G.V,
      G.SV,
      L,
      api_.side ? [api_.side.V, api_.side.I, api_.side.P] : [],
    );
  }),
  alps: safe((k, grids) => {
    if (!on(k)) return;
    for (const G of grids) {
      for (const q of ['hb', 'mb', 'wb'])
        if (G[q]) {
          count('gpu', k, G[q].size);
          G[q].destroy();
          G[q] = null;
        }
      api.cut(k, G, 'M', 'wear');
    }
  }),

  //
  //
  own(a) {
    if (!on('prefetch') || !(a in OWN)) return false;
    count('peak', 'prefetch', OWN[a]);
    S.use('prefetch');
    return true;
  },
  //
  once(k, p) {
    if (!on(k) || !has(k)) return p;
    return {
      catch: (f) => p.catch(f),
      then: (a, b) => {
        const q = p;
        p = Promise.resolve(null);
        return q.then((v) => {
          count('cpu', k, size(v));
          S.use(k);
          return a ? a(v) : v;
        }, b);
      },
    };
  },
  light(L, eng) {
    if (!on('light') || !has('light')) return L;
    safe(() => {
      let n = size(L);
      //
      const g = Object.getOwnPropertyDescriptor(L, 'sky');
      if (g?.get && L.W && L.H) n += L.W * L.H * 4;
      count('cpu', 'light', n);
      S.use('light');
      const X = eng.xAssets;
      if (has('air') && X?.['light-air.bin']) {
        count('cpu', 'air', size(X['light-air.bin']));
        X['light-air.bin'] = null;
        S.use('air');
      }
    })();
    return null;
  },
  end(ctx) {
    if (!S.on) return;
    for (const k of [...held.keys()]) api.now(k);
    if (has('flint')) api.flint(ctx);
  },
};

const files = {},
  orig = new Map();
for (const D of DEFS)
  if (D.f && has(D.id))
    (files[D.f] ||= []).push((s) => {
      if (!on(D.of || D.id)) return null;
      if (!orig.has(D.f)) orig.set(D.f, s);
      try {
        return rewrite(D, s, orig.get(D.f));
      } catch (e) {
        (S.stats.skip ||= {})[D.id] = String(e.message || e);
        return null;
      }
    });

S = register({
  name: 'mem',
  alias: '__bmem',
  files,
  api,
  start: (S, q) => {
    const G = globalThis;
    //
    for (const k of Object.keys(G))
      if (
        /^(flintRec|__forgeRec|__bm(Rec|Learn)|__swiftRecPipes|__(canopy|hidden)Probe|__brisk\w*(Rec|Probe|Check|Learn))$/.test(
          k,
        ) &&
        G[k]
      )
        throw 'recording';
    const k = q.get('brisk.mem.skip');
    try {
      skip = k ? new RegExp(k) : null;
    } catch {
      skip = null;
    }
    held.clear();
    tot.cpu = {};
    tot.gpu = {};
    tot.peak = {};
    Object.assign(S.stats, { cpuMB: 0, gpuMB: 0, peakMB: 0, cpu: {}, gpu: {}, peak: {} });
  },
});
export default S;
