//
import { GATE, K } from './mesh.js';
import { D2R } from './profile.js';

const f = (v) => {
  const s = (+v).toFixed(5);
  return s.includes('.') ? s : s + '.0';
};
const v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const v4 = (a, b, c, d) => `vec4f(${[a, b, c, d].map(f).join(', ')})`;

export const LOOK = {
  pitch: 0.25,
  gap: 0.0032,
  thick: 0.035,
  tile: [0.006, 0.006, 0.0065], //
  tileRough: 0.25,
  tileVary: 1.0,
  tileTilt: 0.018,
  tileWear: 0.5,
  chips: 0.5,
  sheen: 0.25,
  streak: 1.0,
  tileCalm: 1.0,
  tileGrid: 1.0,
  tileGlow: 1.0,
  filler: [0.036, 0.0355, 0.0345], //
  ablative: [0.012, 0.012, 0.012],
  steelColor: [0.68, 0.68, 0.69],
  steelRough: 0.25,
  steelBody: 0.0,
  steelLobe: 0.0,
  steelAniso: 0.3,
  flapRough: 0.28,
  flapBody: 0.12,
  wave: 1.0,
  tint: 1.0,
  frost: 0.0,
  soot: 0.3,
  scorch: 0.45,
  scuff: 0.5,
};

export { f, v2, v3, v4 };
/*                                  */
export function envOf(pr, L, more = {}) {
  const R = pr.R,
    lee = pr.centre + 180;
  const arc = (th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R;
  const arr = (name, l, fn = (v) => v4(...v)) =>
    `const ${name}_N = ${l.length};\nconst ${name}: array<vec4f, ${Math.max(1, l.length)}> = array<vec4f, ${Math.max(1, l.length)}>(${l.length ? l.map(fn).join(', ') : 'vec4f(0.0)'});`;
  const box = (s) => {
    const c = arc((s.th0 + s.th1) / 2),
      h = ((s.th1 - s.th0) / 2) * D2R * R;
    return [s.x0, c - h, s.x1, c + h];
  };
  const src = pr.src || {};
  //
  const tileSpan =
    typeof src.tileSpan === 'function'
      ? (x) => src.tileSpan(x)
      : (x) => {
          const h = pr.half(x);
          return h >= 179.5 ? [0, 360] : [pr.centre - h, pr.centre + h];
        };
  const ST = src.STATIONS || {},
    snapR = (x) => pr.weld0 + Math.round((x - pr.weld0) / pr.ring) * pr.ring;
  const zones = {
    skirt: [pr.x0, snapR(ST.aftDome?.[1] ?? pr.domes?.[0]?.[1] ?? pr.lox[0])],
    tank: null,
    bay: null,
    nose: [pr.weldEnd ?? pr.noseX, pr.x1],
  };
  const z1 = snapR(ST.equipment?.[0] ?? pr.ch4[1]);
  zones.tank = [zones.skirt[1], z1];
  zones.bay = [z1, zones.nose[0]];
  const site = more.site || { x0: 2, x1: 17, th0: 25, th1: 100 };
  //
  const tileEdge = (x) => {
    const h = pr.half(x);
    return h >= 179.5 ? 0 : pr.centre - h;
  };
  const edgeDist = (x, th) => {
    const h = pr.half(x),
      a = Math.abs(((((th - pr.centre + 180) % 360) + 360) % 360) - 180);
    return (a - h) * D2R * R;
  };
  return {
    profile: pr,
    ship: src,
    tileSpan,
    tileEdge,
    edgeDist,
    zones,
    stations: ST,
    rings: src.RINGS || [],
    fittings: src.FITTINGS || pr.fittings || [],
    look: L,
    f,
    v2,
    v3,
    v4,
    arr,
    arc,
    h: (x, th) => [x, arc(th)],
    box,
    D2R,
    wear: 1,
    cfg: {},
    ...more,
    site,
  };
}

const bare = (code) => code.replace(/\/\/.*$/gm, '');
const has = (code, name) => new RegExp(`\\bfn\\s+${name}\\s*\\(`).test(code);

/*                                                   */
function topNames(code) {
  const c = bare(code).replace(/\/\*[\s\S]*?\*\//g, '');
  let d = 0,
    t = '';
  for (const ch of c) {
    if (ch === '{') {
      if (!d) t += ';';
      d++;
    } else if (ch === '}') d--;
    else if (!d) t += ch;
  }
  return [
    ...new Set(
      [...t.matchAll(/(?:^|[;\s>])(?:fn|struct|const|alias|override|var(?:<[^>]*>)?)\s+(\w+)/g)].map((m) => m[1]),
    ),
  ].filter((n) => !/^(tx_|TX_)/.test(n));
}
export const freshOf = (off, wear) => (off ? 0 : wear < 1 ? wear : undefined);
/* 
                                                                                           
                                                
 */
export function skinCode(pr, L, mods = {}, o = {}) {
  const R = pr.R;
  //
  const lee = pr.centre + 180;
  const arc = (th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R;
  //
  const NT = Object.values(mods).some((m) => m.own) ? 512 : 128,
    tab = [];
  for (let k = 0; k < NT; k++) tab.push(pr.half(pr.x0 + ((pr.x1 - pr.x0) * (k + 0.5)) / NT) * D2R);
  const NS = 64,
    slopeT = [];
  for (let k = 0; k < NS; k++) {
    const n = pr.normal(pr.noseX + ((pr.x1 - pr.noseX) * k) / (NS - 1), pr.centre);
    slopeT.push(-n[0] / Math.max(Math.hypot(n[1], n[2]), 0.05));
  }
  const sites = (l, n) => l.slice(0, n);
  const vents = sites(pr.vents, 14),
    thr = sites(pr.thrusters, 14),
    rails = sites(pr.rails, 16),
    ops = sites(pr.openings, 6),
    pins = sites(pr.pins || [], 2),
    panels = sites(pr.panels || [], 3);
  const arr = (name, l, fn) =>
    `const ${name}_N = ${l.length};\nconst ${name}: array<vec4f, ${Math.max(1, l.length)}> = array<vec4f, ${Math.max(1, l.length)}>(${l.length ? l.map(fn).join(', ') : 'vec4f(0.0)'});`;
  const noseLen = pr.x1 - pr.noseX;
  //
  const FL = (pr.flaps || []).filter((q) => q.outline?.length === 4 && q.dir && q.up).slice(0, 4);
  const ln = (p, q, ins) => {
    const ex = q[0] - p[0],
      ey = q[1] - p[1],
      l = Math.hypot(ex, ey);
    let nx = -ey / l,
      ny = ex / l;
    if ((ins[0] - p[0]) * nx + (ins[1] - p[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return [nx, ny, -(nx * p[0] + ny * p[1])];
  };
  const flT = FL.flatMap((F) => {
    const [A, B, C, D] = F.outline,
      le = ln(B, C, A),
      te = ln(C, D, A),
      ro = ln(A, B, C),
      tr = ln(D, A, B);
    const leL = Math.hypot(C[0] - B[0], C[1] - B[1]),
      cr = F.corner ?? 0.3,
      bis = 1 + le[0] * te[0] + le[1] * te[1];
    const O = [C[0] + ((le[0] + te[0]) * cr) / bis, C[1] + ((le[1] + te[1]) * cr) / bis];
    const ab = F.b.map((v, i) => v - F.a[i]),
      wB = ab[0] * F.up[0] + ab[1] * F.up[1] + ab[2] * F.up[2];
    return [
      v4(...F.a, F.thick || 0.5),
      v4(...F.dir, F.wrapW || 0.45),
      v4(...F.up, F.reach || F.span),
      v4(...le, leL),
      v4(...te, F.tipK ?? 0.75),
      v4(...ro, wB),
      v4(...tr, F.seams || 0.9),
      v4(O[0], O[1], cr, (F.rimTile || 0.15) / L.pitch),
      v4(Math.max(ab[0], 0.1), F.rimTile ? 1 : 0, F.a[0] < pr.x0 + 10 ? 1 : 0, 0),
    ];
  });
  //
  const capAt = pr.capAt ?? pr.capX ?? pr.x1 - 5.5;
  const W0 = pr.wins || [];
  let nseam = capAt - (3.0 * noseLen) / 13.6,
    gores = 16,
    goff = 0;
  const circ = 2 * Math.PI * R;
  if (W0.length > 1) {
    const wx = W0.map((w) => w.x),
      wl = (W0[0].len || 0.5) / 2 + (W0[0].frame || 0.1) + 0.1;
    const lo = Math.min(...wx) - wl,
      hi = Math.max(...wx) + wl;
    if (nseam > lo - 0.4 && nseam < hi + 0.4) nseam = lo - 0.55;
    const A = W0.map((w) => arc(w.th)).sort((a, b) => a - b),
      pitch = (A[A.length - 1] - A[0]) / (A.length - 1);
    if (pitch > 0.2) {
      const k = Math.max(1, Math.round(1.6 / pitch));
      gores = Math.max(6, Math.round(circ / (pitch * k)));
      goff = A[0] + pitch / 2;
    }
  }
  const winRow = W0.length
    ? (() => {
        const A = W0.map((w) => arc(w.th)),
          wl = (W0[0].len || 0.5) / 2 + (W0[0].frame || 0.1) + 0.1,
          hw = (((W0[0].w || 0.4) / 2 + 0.2) * R) / Math.max(1, pr.radius(W0[0].x));
        return v4(
          Math.min(...W0.map((w) => w.x)) - wl,
          Math.min(...A) - hw,
          Math.max(...W0.map((w) => w.x)) + wl,
          Math.max(...A) + hw,
        );
      })()
    : v4(1e4, 0, 1e4, 0);
  const rect = (s) => {
    const c = arc((s.th0 + s.th1) / 2),
      h = ((s.th1 - s.th0) / 2) * D2R * R;
    return v4(s.x0, c - h, s.x1, c + h);
  };
  const pads = sites(
    (pr.pads || []).filter((q) => q.x1 > pr.noseX - 1),
    6,
  );
  const domes = (pr.domes || []).slice(0, 3);
  //
  const rt = [
    ...rails.flatMap((r) => [
      [r.from[0], arc(r.from[1])],
      [r.to[0], arc(r.to[1])],
    ]),
    ...ops.flatMap((o) => [
      [o.x0, arc((o.th0 + o.th1) / 2)],
      [o.x1, arc((o.th0 + o.th1) / 2)],
    ]),
  ];
  const route = rt.length
    ? [
        Math.min(...rt.map((q) => q[0])),
        Math.min(...rt.map((q) => q[1])),
        Math.max(...rt.map((q) => q[0])),
        Math.max(...rt.map((q) => q[1])),
      ]
    : [1e4, 0, 1e4, 0];
  const railArc = rails.length ? rails.reduce((m, r) => m + arc(r.from[1]), 0) / rails.length : 0;
  const flat = new Set(o.flat || []);
  const FLAT = {
    steel: 'fn sk_steel(c: SkCtx) -> SkSurf { return sk_steel_base(c); }',
    tiles:
      'fn sk_tiles(c: SkCtx) -> SkSurf { return sk_tile_base(c); }\nfn sk_tile_side(c: SkCtx) -> SkSurf { return sk_tile_base(c); }\nfn sk_tile_cap(c: SkCtx) -> SkSurf { return sk_tile_base(c); }\nfn sk_ablative(c: SkCtx) -> SkSurf { return sk_tile_base(c); }',
    features: 'fn sk_features(c: SkCtx, s: SkSurf) -> SkSurf { return s; }',
    weathering:
      'fn sk_wear_steel(c: SkCtx, s: SkSurf) -> SkSurf { return s; }\nfn sk_wear_tiles(c: SkCtx, s: SkSurf) -> SkSurf { return s; }',
  };
  //
  const real = (k) => mods[k] || {},
    mineK = (k) => !!real(k).own,
    keeps = (k, w) => [].concat(real(k).keep || []).includes(w);
  const oldOver = (w, surf, hook) =>
    !mineK(w) &&
    !flat.has(w) &&
    (!((real(surf).own && flat.has(surf)) || real(surf).carry || has(bare(real(surf).code || ''), hook)) ||
      keeps(surf, w));
  const oldWS = oldOver('weathering', 'steel', 'sk_steel'),
    oldWT = oldOver('weathering', 'tiles', 'sk_tiles'),
    oldF = oldOver('features', 'steel', 'sk_steel');
  const oldParts = !mineK('tiles') || keeps('tiles', 'parts');
  //
  const carried = {},
    cK = {};
  for (const [k, hook, pre] of [
    ['steel', 'sk_steel', 'sks_'],
    ['tiles', 'sk_tiles', 'skt_'],
  ]) {
    const C = real(k).carry;
    if (!C) continue;
    carried[k] = pre;
    cK[k] = real(k).kinds || [];
    const top = topNames(C);
    const re = new RegExp(`(?<![.\\w])(${[...top].join('|')})\\b`, 'g');
    let src = C.replace(re, (n) => pre + n);
    const ev = `${pre}skn_eval`;
    src += `
fn ${pre}eval(i: MkIn, V: vec3f, x0: MkExtra) -> MkOut { var x = x0;${real(k).keepFar ? '' : ' x.user.x = x.user.x & ~(1u << 20u);'}
  let kd = x.user.x & 15u; if ((kd == 13u || kd == 15u)${cK[k].length ? ' && ((x.user.x >> 21u) & 1u) != 0u' : ''}) { x.user.x = (x.user.x & 0xfff00000u) | 1u; }
  return ${ev}(i, V, x); }
fn ${pre}surf(c: SkCtx) -> SkSurf { let o = ${pre}eval(c.i, c.V, c.x); var s = sk_surf(c);
  s.albedo = o.s.albedo; s.rough = o.s.rough; s.n = o.s.n; s.metal = o.s.metal; s.anisoDir = o.s.anisoDir; s.aniso = o.s.aniso; s.cavity = 1.0; s.occl = o.occl / max(c.ao, 1e-3);
  s.selfShadow = o.selfShadow; s.f0 = o.s.f0; s.sheen = o.s.sheen; s.coat = o.s.coat; s.coatRough = o.s.coatRough; s.emit = o.emit - ofm_out(c.i, c.x, o.s).emit; sk_ch = o.s.height; return s; }
fn ${hook}(c: SkCtx) -> SkSurf { var s = ${pre}surf(c);
${k === 'steel' ? '  s.id = vec2i(i32(floor((c.q.x - skn_W0) / skn_RING)), 0); s.rnd = skn_r4(skn_h(s.id, 77u)); s.aux = vec4f(sk_ring(c.q.x), 9.0, 0, 0);' : '  let H = skn_hex(c.q); s.id = skn_wrap(H.c, c.wrapN); s.rnd = skn_r4(skn_h(s.id, c.seed)); let de = skn_edge(H.o).x; s.aux = vec4f(de, 1.0 - mk_ss(0.0, skn_GAP, de), 0, skn_vis(skn_P, c.fp));'}
  return s; }
`;
    mods = { ...mods, [k]: { ...mods[k], code: src + (mods[k].code || '') } };
  }
  if (flat.size)
    mods = Object.fromEntries(
      Object.entries(mods).map(([k, m]) => [k, flat.has(k) && FLAT[k] ? { ...m, code: FLAT[k] } : m]),
    );
  const code = (k) => mods[k]?.code || '';
  const E = envOf(pr, L, { site: o.site });
  const ORDER = ['steel', 'tiles', 'features', 'weathering', 'dense-tiles', 'dense-steel', 'mirror'],
    parts = ORDER.map(code);
  //
  let glue = '';
  for (const h of ['sk_dense_steel', 'sk_dense_tiles', 'sk_dense_feature', 'sk_dense_post']) {
    const re = new RegExp(`\\b${h}\\b`, 'g'),
      who = parts.map((c, k) => (has(bare(c), h) ? k : -1)).filter((k) => k >= 0);
    if (who.length < 2) continue;
    for (const k of who) parts[k] = parts[k].replace(re, `${h}_${k}`);
    glue += `fn ${h}(c: SkCtx, s: SkSurf) -> SkSurf { var o = s; ${who.map((k) => `o = ${h}_${k}(c, o);`).join(' ')} return o; }\n`;
  }
  let all = parts.join('\n') + '\n' + glue;
  //
  const LODF = {
    lod_data: 'fn lod_data() -> vec4f { return vec4f(0.0); }',
    lod_level: 'fn lod_level() -> f32 { return -1.0; }',
    lod_blend: 'fn lod_blend() -> f32 { return 0.0; }',
  };
  all =
    all.replace(/fn\s+lod_(data|level|blend)\s*\(\s*\)\s*->\s*\w+\s*\{[^}]*\}/g, '') +
    '\n' +
    Object.values(LODF).join('\n') +
    '\n';
  all = all.replace(/\bconst\s+SK_(DULLER|SATIN)\b[^;]*;/g, '');
  const plain = bare(all),
    H = (n) => has(plain, n);
  //
  let fb = '';
  for (const k of ['steel', 'tiles', 'features', 'weathering']) {
    const F = mods[k]?.fallback || '';
    if (!F || F === code(k)) continue;
    for (const m of F.matchAll(/^fn (\w+)\([\s\S]*?^\}\n/gm)) if (!H(m[1])) fb += m[0];
  }
  const wear = Math.min(2, Math.max(0, o.wear ?? 1));
  const own = !!o.ownMirror;
  const ownSteel = H('sk_steel'),
    ownTiles = H('sk_tiles');
  const wTiles = H('sk_wear_tiles');
  const wk = wear;
  if (wk !== 1)
    L = {
      ...L,
      soot: L.soot * wk,
      scorch: L.scorch * wk,
      scuff: L.scuff * wk,
      tileWear: L.tileWear * wk,
      streak: L.streak * wk,
      chips: L.chips * (wear < 1 ? 0.4 + 0.6 * wear : wk),
    };
  if (!oldWT) L = { ...L, tileWear: 0, streak: 0, chips: 0 };
  const races = (pr.fittings || []).filter((q) => q.kind === 'raceway' && q.x0 !== undefined).slice(0, 4);
  const hinges = (pr.flaps || []).filter((q) => q.xa !== undefined && q.th !== undefined).slice(0, 4);
  const opOf = (re) => {
    const q = (pr.openings || []).find((v) => re.test(String(v.id)));
    return q ? rect(q) : v4(1e4, 0, 1e4, 0);
  };
  const site = E.site,
    Z = E.zones;
  const custom = [
    'sk_steel',
    'sk_steel_over',
    'sk_tiles',
    'sk_tiles_over',
    'sk_tile_side',
    'sk_tile_cap',
    'sk_ablative',
    'sk_features',
    'sk_feature',
    'sk_wear_pre',
    'sk_wear_steel',
    'sk_wear_tiles',
    'sk_dense_steel',
    'sk_dense_tiles',
    'sk_dense_feature',
    'sk_dense_post',
    'sk_dense_own',
  ].some(H);
  //
  //
  const GATE0 = {
    steel: /select\(vec2f\(0\.012, 0\.024\), vec2f\(0\.006, 0\.012\), wide\)/,
    weathering: /if \(near > 0\.0 && !c\.far\)/,
    'dense-steel': /select\(1\.0 - smoothstep\(ds_FADE\.x, ds_FADE\.y, fp\), 0\.0, c\.far\)/,
  };
  const fromOf = (k) => {
    if (!o.mixed) return null;
    const v = mods[k]?.farFrom;
    if (v === false) return null;
    if (typeof v === 'number') return v;
    if (v === true) return Infinity;
    return GATE0[k]?.test(code(k)) ? (k === 'dense-steel' ? Infinity : 0.03) : null;
  };
  const ownerOf = (n) => ORDER.find((k) => has(bare(code(k)), n) && fromOf(k) !== null);
  const gate = (n, body) => {
    const k = o.mixed && body ? ownerOf(n) : null,
      v = k ? fromOf(k) : null;
    if (v === null) return body;
    return `c.far = ${isFinite(v) ? `skFar && fp > ${f(v)}` : 'false'}; ${body} c.far = skFar;`;
  };
  const over = (n, pre = 's = sk_fold(c, s); ') => (H(n) ? gate(n, `${pre}s = ${n}(c, s);`) : '');
  const pre = H('sk_wear_pre') ? 'c.pre = sk_wear_pre(c);' : '';
  const feat = !oldF
    ? over('sk_features')
    : 'if (c.steel && c.hull && c.kind == SK_STEEL) { s = sk_put(s, skn_feat0(c.q, c.fp, sk_to(s))); }';
  const wS = !oldWS
    ? over('sk_wear_steel')
    : 's = sk_put(s, skn_wear0(c.q, c.gx, c.gy, c.fp, c.hull, select(skn_R, c.rad, c.hull), c.heat, c.soot, sk_to(s)));';
  const wT = !oldWT ? over('sk_wear_tiles') : ownTiles ? 's = skn_twea0(c, s);' : '';
  const wT3 = !oldWT ? over('sk_wear_tiles') : H('sk_ablative') ? 'if (kind == SK_ABL) { s = skn_twea0(c, s); }' : '';
  const part3 = (n) => (H(n) ? n : carried.tiles ? 'skt_surf' : oldParts || !ownTiles ? 'sk_tiles0' : 'sk_part1');
  const marks =
    !oldWT || ownTiles
      ? ''
      : 'skn_flow = skn_marks(i.pos); if (kind != SK_EDGE) { skn_lost = skn_lost0(i.pos, q, sc); }';
  const rmin = own && ownSteel ? 0.03 : 0.08;
  const shift = !own && o.roughBase && !carried.steel ? `s.rough += ${f(0.25 - o.roughBase)};` : '';
  const anyC = carried.steel || carried.tiles;
  const isC = anyC
    ? '(' +
      [carried.steel && 'stage == 1', carried.tiles && '(stage == 2 || stage == 3)'].filter(Boolean).join(' || ') +
      ')'
    : '';
  const later = (n) => H(n) || H('sk_features') || H('sk_wear_pre');
  const ck = (k) =>
    cK[k]?.length ? `(((x.user.x >> 21u) & 1u) == 0u && (${cK[k].map((n) => `kind == ${n}u`).join(' || ')}))` : 'false';
  const direct =
    (carried.steel && !later('sk_steel_over') && !H('sk_dense_steel') && !wS && !shift
      ? `if (kind == 1u || kind == 8u || ${ck('steel')}) { return sks_eval(i, V, x); }\n`
      : '') +
    (carried.tiles && !later('sk_tiles_over') && !H('sk_dense_tiles') && !wT && !wT3
      ? `if ((kind != 1u && kind != 8u && kind < 12u) || ${ck('tiles')}) { return skt_eval(i, V, x); }\n`
      : '');
  const remap =
    (cK.steel?.length ? `if (${ck('steel')}) { kind = 1u; }\n` : '') +
    (cK.tiles?.length ? `if (${ck('tiles')}) { kind = 2u; ckind = true; }\n` : '');
  const dS = over('sk_dense_steel'),
    dT = over('sk_dense_tiles'),
    dF = over('sk_dense_feature'),
    dP = over('sk_dense_post');
  //
  const one = ownSteel && ownTiles && !oldF && !oldWS && !oldWT && !anyC && !o.apart;
  const clay = o.clay
    ? 's = sk_surf(c); s.albedo = vec3f(0.35); s.rough = 0.75; s.metal = 0.0; s.f0 = 0.04; s.n = c.ng; s.occl = 1.0;'
    : '';
  const consts = `const SK_DENSE = ${o.dense === false ? 'false' : 'true'};
${anyC ? 'var<private> sk_ch: f32 = 0.0;' : ''}
const SK_DULLER = ${o.duller ? 'true' : 'false'}; const SK_SATIN = ${f(o.satin ?? 0)};
const SK_WEAR = ${f(wear)}; const SK_MIRROR = ${own ? 'true' : 'false'};
const SK_HATCH = ${opOf(/hatch|lock/i)}; const SK_BAY = ${opOf(/bay/i)}; const SK_SITE = ${rect(site)};
const SK_Z_SKIRT = 0u; const SK_Z_TANK = 1u; const SK_Z_BAY = 2u; const SK_Z_NOSE = 3u;
const SK_ZONES = ${v3([Z.tank[0], Z.bay[0], Z.nose[0]])};
fn sk_zone(x: f32) -> u32 { return select(select(select(SK_Z_NOSE, SK_Z_BAY, x < SK_ZONES.z), SK_Z_TANK, x < SK_ZONES.y), SK_Z_SKIRT, x < SK_ZONES.x); }
${arr('sk_races', races, (q) => v4(q.x0, q.x1, arc(q.th), (q.w || 0.4) / 2))}
${arr('sk_hinges', hinges, (q) => v4(q.xa, arc(q.th), q.xb, arc(q.th)))}
`;
  const body = /* wgsl */ `
const skn_P = ${f(L.pitch)};
const skn_DU = ${f((L.pitch * Math.sqrt(3)) / 2)};
const skn_GAP = ${f(L.gap)};
const skn_X0 = ${f(pr.x0)}; const skn_X1 = ${f(pr.x1)}; const skn_R = ${f(R)}; const skn_NX = ${f(pr.noseX)};
const skn_RING = ${f(pr.ring)}; const skn_W0 = ${f(pr.weld0)};
const skn_LEE = ${f(lee * D2R)};
const skn_LOX = ${v2(...pr.lox)}; const skn_CH4 = ${v2(...pr.ch4)};
const skn_TILE = ${v3(L.tile)}; const skn_FILL = ${v3(L.filler)}; const skn_STEEL = ${v3(L.steelColor)};
const skn_FROST = ${f(L.frost)}; const skn_SOOT = ${f(L.soot)}; const skn_SCORCH = ${f(L.scorch)}; const skn_SCUFF = ${f(L.scuff)};
const skn_WAVE = ${f(L.wave * 0.75)}; const skn_TINT = ${f(L.tint)}; const skn_WEAR = ${f(L.tileWear)}; const skn_CHIPS = ${f(L.chips)};
const skn_SHEEN = ${f(L.sheen)}; const skn_CALM = ${f(L.tileCalm)}; const skn_GRID = ${f(L.tileGrid)}; const skn_GLOW = ${f(L.tileGlow)}; const skn_STREAK = ${f(L.streak)}; const skn_ABL = ${v3(L.ablative)}; 
const skn_VARY = ${f(L.tileVary)}; const skn_TILT = ${f(L.tileTilt)}; const skn_TR = ${f(L.tileRough)}; const skn_SR = ${f(L.steelRough)};
const skn_slope: array<f32, ${NS}> = array<f32, ${NS}>(${slopeT.map(f).join(', ')});
const skn_span: array<f32, ${NT}> = array<f32, ${NT}>(${tab.map(f).join(', ')});
${arr('skn_vents', vents, (s) => v4(s.x, arc(s.th), s.k, s.r || 0.1))}
${arr('skn_thr', thr, (s) => v4(s.x, arc(s.th), s.k, (s.len || 0.9) / 2))}
${arr('skn_rails', rails, (s) => v4(s.from[0], arc(s.from[1]), s.to[0], arc(s.to[1])))}
${arr('skn_ops', ops, (s) => {
  const c = arc((s.th0 + s.th1) / 2),
    h = ((s.th1 - s.th0) / 2) * D2R * R;
  return v4(s.x0, c - h, s.x1, c + h);
})}
${arr('skn_pins', pins, (s) => v4(s.x, arc(s.th), s.k, 0))}
${arr('skn_pan', panels, (s) => {
  const c = arc((s.th0 + s.th1) / 2),
    h = ((s.th1 - s.th0) / 2) * D2R * R;
  return v4(s.x0, c - h, s.x1, c + h);
})}
${arr('skn_pads', pads, rect)}
${arr('skn_domes', domes, (d) => v4(d[0], d[1], 0, 0))}
const skn_NSEAM = ${f(nseam)}; const skn_GORE = ${f(circ / gores)}; const skn_GOFF = ${f(goff)}; const skn_WIN = ${winRow}; const skn_CAPX = ${f(capAt)};
const skn_ROUTE = ${v4(...route)}; const skn_RAILY = ${f(railArc)};
const skn_FLN = ${FL.length};
const skn_fl: array<vec4f, ${Math.max(9, flT.length)}> = array<vec4f, ${Math.max(9, flT.length)}>(${flT.length ? flT.join(', ') : Array(9).fill('vec4f(0.0)').join(', ')});
const skn_FOOT = ${pr.foot ? v4(pr.foot.x, arc(pr.foot.th), 1, 0) : v4(0, 0, 0, 0)};

fn skn_h(c: vec2i, s: u32) -> u32 { return mk_pcg((bitcast<u32>(c.x) * 1597334677u) ^ mk_pcg((bitcast<u32>(c.y) * 3812015801u) ^ s)); }
fn skn_r4(h: u32) -> vec4f { let g = mk_pcg(h ^ 0x9e3779b9u); return vec4f(f32(h & 65535u), f32(h >> 16u), f32(g & 65535u), f32(g >> 16u)) / 65535.0; }
fn skn_vis(s: f32, fp: f32) -> f32 { return 1.0 - mk_ss(0.2, 0.6, fp / s); }
fn skn_tex(q: vec2f, l: i32, sc: vec2f, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(mk_tU, mk_s, q / sc, l, gx / sc, gy / sc); }
//                                                     
fn skn_g(c: vec2i, s: u32) -> vec2f { let a = mk_h2(c, s) * 6.2831853; return vec2f(cos(a), sin(a)); }
fn skn_nd(p: vec2f, s: u32) -> vec3f {
  let i = vec2i(floor(p)); let w = fract(p);
  let u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0); let du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  let ga = skn_g(i, s); let gb = skn_g(i + vec2i(1, 0), s); let gc = skn_g(i + vec2i(0, 1), s); let gd = skn_g(i + vec2i(1, 1), s);
  let va = dot(ga, w); let vb = dot(gb, w - vec2f(1, 0)); let vc = dot(gc, w - vec2f(0, 1)); let vd = dot(gd, w - vec2f(1, 1));
  let k = va - vb - vc + vd;
  return vec3f(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2f(vb, vc) - va));
}
//                                        
fn skn_hn(p: vec3f) -> vec3f {
  var s = 0.0;
  if (p.x > skn_NX) { let t = clamp((p.x - skn_NX) / max(skn_X1 - skn_NX, 0.01) * ${NS - 1}.0, 0.0, ${NS - 1}.999 - 1.0); let k = i32(t); s = mix(skn_slope[k], skn_slope[min(k + 1, ${NS - 1})], fract(t)); }
  return normalize(vec3f(-s, normalize(p.yz + vec2f(1e-6, 0.0))));
}
fn skn_half(x: f32) -> f32 {
  let t = clamp((x - skn_X0) / (skn_X1 - skn_X0) * ${NT}.0 - 0.5, 0.0, ${NT - 1}.001);
  let k = i32(t); return mix(skn_span[k], skn_span[min(k + 1, ${NT - 1})], fract(t));
}
//                                            
fn skn_ang(p: vec3f) -> f32 { let a = atan2(p.z, p.y) - skn_LEE; return a - 6.2831853 * round(a / 6.2831853); }
fn skn_seg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let ab = b - a; let t = saturate(dot(p - a, ab) / max(dot(ab, ab), 1e-6)); return length(p - a - ab * t); }
fn skn_rr(q: vec2f, hs: vec2f, r: f32) -> f32 { let d = abs(q) - hs + r; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - r; }
//                                                                
fn skn_line(d: f32, w: f32, fp: f32, hold: f32) -> f32 { let ww = max(w, min(fp * 0.5, w * hold)); return mk_line(d, ww, fp) * mix(1.0, 0.55, saturate((ww / w - 1.0) / max(hold - 1.0, 1e-3))); }

//                                                                       
struct SknHex { c: vec2i, o: vec2f, ctr: vec2f };
fn skn_ctr(c: vec2i) -> vec2f { return vec2f(f32(c.x) * skn_DU, (f32(c.y) + 0.5 * f32(c.x & 1)) * skn_P); }
fn skn_hex(q: vec2f) -> SknHex {
  let i0 = i32(floor(q.x / skn_DU));
  let a = vec2i(i0, i32(round(q.y / skn_P - 0.5 * f32(i0 & 1))));
  let i1 = i0 + 1;
  let b = vec2i(i1, i32(round(q.y / skn_P - 0.5 * f32(i1 & 1))));
  let oa = q - skn_ctr(a); let ob = q - skn_ctr(b);
  var h: SknHex;
  if (dot(oa, oa) < dot(ob, ob)) { h.c = a; h.o = oa; } else { h.c = b; h.o = ob; }
  h.ctr = q - h.o; return h;
}
//                                                            
fn skn_edge(o: vec2f) -> vec4f {
  let n0 = vec2f(0.8660254, 0.5); let n1 = vec2f(0.0, 1.0); let n2 = vec2f(-0.8660254, 0.5);
  let d = vec3f(dot(o, n0), dot(o, n1), dot(o, n2)); let ad = abs(d);
  var n = n0; var k = 0.0; var m = d.x;
  if (ad.y > ad.x && ad.y >= ad.z) { n = n1; k = 1.0; m = d.y; } else if (ad.z > ad.x && ad.z > ad.y) { n = n2; k = 2.0; m = d.z; }
  if (m < 0.0) { n = -n; k += 3.0; }
  return vec4f(skn_P * 0.5 - abs(m), k, n);
}
fn skn_nb(c: vec2i, k: i32) -> vec2i {
  let par = c.x & 1;
  switch k { case 0: { return c + vec2i(1, par); } case 1: { return c + vec2i(0, 1); } case 2: { return c + vec2i(-1, par); }
    case 3: { return c + vec2i(-1, par - 1); } case 4: { return c + vec2i(0, -1); } default: { return c + vec2i(1, par - 1); } }
}
fn skn_wrap(c: vec2i, n: i32) -> vec2i { if (n <= 0) { return c; } let h = n >> 1u; return vec2i(c.x, (((c.y + h) % n) + n) % n - h); }

struct SknTile { col: vec3f, rough: f32, tilt: vec2f, wear: f32, r: vec4f, r2: vec4f, r3: vec4f };
//                                                                    
fn skn_heat(p: vec3f) -> f32 {
  let wind = saturate(-p.y / max(length(p.yz), 0.1));
  let nose = mk_ss(skn_NX, skn_X1 - 2.0, p.x);
  let aft = 1.0 - mk_ss(skn_X0, skn_X0 + 10.0, p.x);
  return saturate(0.25 + 0.35 * wind * wind + 0.45 * nose + 0.15 * aft);
}
struct SknS { c: vec3f, r: f32, m: f32, sl: vec2f, cav: f32, sh: f32, f0: f32, an: f32 };
//                                       
var<private> skn_cutd: f32 = 1e3;     //                                      
var<private> skn_cutn: vec2f = vec2f(0.0, 1.0);
var<private> skn_gk: f32 = 1.0;       //                            
var<private> skn_flow: vec3f = vec3f(0.0); //                                     
var<private> skn_lost: f32 = 0.0;     //                                               
var<private> skn_lift: f32 = 1.0;     //                                                                 
var<private> skn_calm: f32 = 0.0;     // 0 close up, 1 where single tiles would break a reflection into blotches
var<private> skn_rub: f32 = 0.0;      //                              

//                                                                       
//                                                                                                        
//                                                                                 
fn skn_temper(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.0, 0.90, 0.72), mk_ss(0.05, 0.4, t));
  c = mix(c, vec3f(0.86, 0.70, 0.58), mk_ss(0.4, 0.65, t));
  c = mix(c, vec3f(0.66, 0.64, 0.74), mk_ss(0.65, 0.85, t));
  return mix(c, vec3f(0.55, 0.53, 0.52), mk_ss(0.85, 1.0, t));
}
//                                                                                    
fn skn_iris(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.0, 0.90, 0.70), mk_ss(0.0, 0.25, t));
  c = mix(c, vec3f(0.98, 0.76, 0.58), mk_ss(0.25, 0.45, t));
  c = mix(c, vec3f(0.86, 0.64, 0.66), mk_ss(0.45, 0.62, t));
  c = mix(c, vec3f(0.70, 0.66, 0.86), mk_ss(0.62, 0.8, t));
  return mix(c, vec3f(0.64, 0.76, 0.92), mk_ss(0.8, 1.0, t));
}
fn skn_weld(d: f32, a: f32, fp: f32, s: u32, strength: f32) -> vec4f {
  let ad = abs(d);
  let wob = mk_vn(vec2f(a * 1.7, 3.0), s) ;
  let wob2 = mk_vn(vec2f(a * 9.0, 7.0), s + 1u);
  let bead = skn_line(d, 0.007, fp, 6.0);
  let reach = (0.025 + 0.025 * wob) * strength;
  //                                                                      
  let rw = max(reach, min(fp, reach * 3.0));
  let ht = pow(1.0 - saturate((ad + (wob2 - 0.5) * 0.01) / rw), 0.8) * (reach / rw) * min(1.0, rw / max(fp, 1e-5) * 1.5);
  //                                             
  let sw = max(0.09, fp * 2.0);
  let x = d / sw;
  var sl = 0.035 * x * exp(-x * x) * sqrt(0.09 / sw) * (0.6 + 0.8 * wob);
  //                  
  let bw = max(0.009, fp);
  sl -= clamp(d / bw, -1.0, 1.0) * 0.75 * (1.0 - mk_ss(bw * 0.7, bw * 1.3, ad)) * sqrt(0.009 / bw);
  let band = (1.0 - mk_ss(0.08, 0.14 + fp, ad + (wob - 0.5) * 0.04));
  return vec4f(bead, ht, sl, band);
}

var<private> skn_seams: f32 = 1.0;
var<private> skn_pitch: vec2f = vec2f(0.7, 0.3);   //                                       
var<private> skn_seg2: f32 = 2.2;
var<private> skn_tone: f32 = 1.0;            //                                                
var<private> skn_swell: vec2f = vec2f(0.0);  //                          
//                                                                                                  
fn skn_keep(n: vec3f, V: vec3f, L: vec3f, alb: f32, rough: f32, keep: f32) -> f32 {
  let nl = dot(n, L); if (nl <= 0.0) { return 1.0; }
  let nv = max(dot(n, V), 1e-3); let H = normalize(L + V); let nh = max(dot(n, H), 0.0); let vh = saturate(dot(V, H));
  let a = max(rough * rough, 0.002); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159 * d * d);
  let G = 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-5);
  let q = 1.0 - vh; let F = 0.04 + 0.96 * q * q * q * q * q;
  let spec = D * G * F; let dif = alb / 3.14159;
  let rake = mix(1.0, min(inverseSqrt(max(nl, 0.1)), 1.8), 0.15);
  //                                                                                                        
  let core = mk_ss(0.05, 0.5, D * 3.14159 * a2);
  return saturate((dif + spec * keep * mix(0.35, 1.0, core)) / (dif + spec) / rake);
}
${consts}
//                                                                                              
const SK_STEEL = 1u; const SK_SHELL = 2u; const SK_SOLID = 3u; const SK_WALL = 4u; const SK_FELT = 5u; const SK_CAP = 6u;
const SK_PTILES = 7u; const SK_PSTEEL = 8u; const SK_INNER = 9u; const SK_EDGE = 10u; const SK_ABL = 11u;
const SK_OWN_TILES = 12u; const SK_OWN_STEEL = 13u; const SK_OWN_FEATURE = 14u; const SK_OWN_FEATURE_STEEL = 15u;

var<private> sk_tid: vec2i = vec2i(0);
var<private> sk_trnd: vec4f = vec4f(0.5);
var<private> sk_taux: vec4f = vec4f(0.0);
var<private> sk_dots: f32 = 0.0;
var<private> sk_b0: vec3f = vec3f(0, 1, 0);

fn skn_blank() -> SknS { var o: SknS; o.c = vec3f(0.05); o.r = 0.6; o.m = 0.0; o.sl = vec2f(0.0); o.cav = 1.0; o.sh = 0.0; o.f0 = 0.04; o.an = 0.0; return o; }

struct SkCtx {
  kind: u32, tag: u32, sub: u32, seed: u32,
  steel: bool, hull: bool, solid: bool, far: bool,
  pos: vec3f, ng: vec3f, hn: vec3f, T: vec3f, B: vec3f, V: vec3f, L: vec3f, V2: vec3f, L2: vec3f,
  dpx: vec3f, dpy: vec3f,
  q: vec2f, gx: vec2f, gy: vec2f, fp: f32, scale: f32,
  h: vec2f, hgx: vec2f, hgy: vec2f, th: f32, rad: f32, edge: f32,
  flow: vec2f, flowq: vec2f, heat: f32, soot: f32,
  lim: vec2f, wrapN: i32, mask: u32, cutd: f32, cutn: vec2f, calm: f32, along: f32,
  seams: f32, pitch: vec2f,
  flapD: vec3f, flapE: vec2f,
  uv: vec2f, vedge: f32, ao: f32, extra: vec4f,
  pre: vec4f,
  dense: bool, level: f32, blend: f32, ldata: vec4f,
  dist: f32, farK: f32,
  i: MkIn, x: MkExtra,
};

struct SkSurf {
  albedo: vec3f, rough: f32, n: vec3f, metal: f32,
  anisoDir: vec3f, aniso: f32,
  cavity: f32, occl: f32, selfShadow: f32, f0: f32,
  sheen: f32, coat: f32, coatRough: f32, emit: vec3f,
  slope: vec2f, keep: f32,
  id: vec2i, rnd: vec4f, aux: vec4f, user: vec4f,
};

fn sk_surf(c: SkCtx) -> SkSurf {
  var s: SkSurf; s.albedo = vec3f(0.05); s.rough = 0.6; s.n = c.ng; s.anisoDir = c.T; s.cavity = 1.0; s.occl = 1.0; s.f0 = 0.04; s.coatRough = 0.1;
  s.keep = 1.0; s.rnd = vec4f(0.5); s.aux = vec4f(9.0, 9.0, 0, 0);
  return s;
}
//                                     
fn sk_steel_base(c: SkCtx) -> SkSurf {
  var s = sk_surf(c); s.albedo = vec3f(0.62, 0.62, 0.63); s.rough = 0.16; s.metal = 1.0; s.aniso = 0.4;
  s.anisoDir = select(c.B, c.T, c.hull && c.pos.x > skn_NX); s.keep = 1.0;
  return s;
}
fn sk_tile_base(c: SkCtx) -> SkSurf { var s = sk_surf(c); s.albedo = skn_TILE; s.rough = skn_TR; s.f0 = 0.035; s.aux = vec4f(0.1, 0, 0, 1); return s; }
//                                                 
fn sk_bend(c: SkCtx, n: vec3f, sl: vec2f) -> vec3f { let g = c.T * sl.x + c.B * sl.y; return normalize(n - (g - n * dot(g, n))); }
fn sk_fold(c: SkCtx, s0: SkSurf) -> SkSurf { var s = s0; if (any(s.slope != vec2f(0.0))) { s.n = sk_bend(c, s.n, s.slope); s.slope = vec2f(0.0); } return s; }
fn sk_from(c: SkCtx, o: SknS) -> SkSurf { var s = sk_surf(c); s.albedo = o.c; s.rough = o.r; s.metal = o.m; s.slope = o.sl; s.cavity = o.cav; s.selfShadow = o.sh; s.f0 = o.f0; s.aniso = o.an; s.keep = skn_SHEEN; s.id = sk_tid; s.rnd = sk_trnd; s.aux = sk_taux; return s; }
fn sk_to(s: SkSurf) -> SknS { var o: SknS; o.c = s.albedo; o.r = s.rough; o.m = s.metal; o.sl = s.slope; o.cav = s.cavity; o.sh = s.selfShadow; o.f0 = s.f0; o.an = s.aniso; return o; }

fn sk_wear(a: f32, b: f32, c: f32) -> f32 { return select(mix(b, c, SK_WEAR - 1.0), mix(a, b, SK_WEAR), SK_WEAR < 1.0); }
fn sk_wear3(a: vec3f, b: vec3f, c: vec3f) -> vec3f { return select(mix(b, c, SK_WEAR - 1.0), mix(a, b, SK_WEAR), SK_WEAR < 1.0); }

fn sk_h(p: vec3f) -> vec2f { return vec2f(p.x, skn_ang(p) * skn_R); }
fn sk_belly(h: vec2f) -> f32 { let a = h.y / skn_R; return (3.14159265 - abs(a)) * select(1.0, -1.0, a < 0.0) * skn_R; }
//                                                     
fn sk_span(x: f32) -> vec2f { let h = degrees(skn_half(x)); let c = degrees(skn_LEE) - 180.0; return select(vec2f(c - h, c + h), vec2f(0.0, 360.0), h > 179.5); }
fn sk_tile_edge(x: f32) -> f32 { return sk_span(x).x; }
fn sk_edge(h: vec2f) -> f32 { return (3.14159265 - skn_half(h.x)) * skn_R - abs(h.y); }
fn sk_flow(h: vec2f) -> vec2f {
  let b = sk_belly(h); let side = select(1.0, -1.0, h.y < 0.0);
  let around = mk_ss(0.0, 3.0, abs(b)) * (1.0 - 0.7 * mk_ss(skn_R * 2.2, skn_R * 3.1, abs(b)));
  let nose = mk_ss(skn_NX - 2.0, skn_X1 - 3.0, h.x);
  return normalize(vec2f(-(0.55 + 0.6 * nose), -side * around));
}
fn sk_down(h: vec2f, src: vec2f) -> vec2f {
  var d = h - src; let C = 6.2831853 * skn_R; d.y -= C * round(d.y / C);
  let f = sk_flow(src); return vec2f(dot(d, f), dot(d, vec2f(-f.y, f.x)));
}
fn sk_ring(x: f32) -> f32 { let t = (x - skn_W0) / skn_RING; return (t - round(t)) * skn_RING; }
fn sk_box(h: vec2f, v: vec4f) -> f32 { return skn_rr(h - (v.xy + v.zw) * 0.5, (v.zw - v.xy) * 0.5, 0.2); }
fn sk_open(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_ops_N; k++) { d = min(d, sk_box(h, skn_ops[k])); } return d; }
fn sk_rail(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_rails_N; k++) { let v = skn_rails[k]; d = min(d, skn_seg(h, v.xy, v.zw)); } return d; }
fn sk_foot(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_rails_N; k++) { let v = skn_rails[k]; d = min(d, min(length(h - v.xy), length(h - v.zw))); } return d; }
fn sk_vent(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_vents_N; k++) { d = min(d, length(h - skn_vents[k].xy)); } return d; }
fn sk_thr(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_thr_N; k++) { d = min(d, length(h - skn_thr[k].xy)); } return d; }
fn sk_pin(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < skn_pins_N; k++) { d = min(d, length(h - skn_pins[k].xy)); } return d; }
fn sk_race(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < sk_races_N; k++) { let v = sk_races[k]; d = min(d, skn_seg(h, vec2f(v.x, v.z), vec2f(v.y, v.z)) - v.w); } return d; }
fn sk_hinge(h: vec2f) -> f32 { var d = 1e3; for (var k = 0; k < sk_hinges_N; k++) { let v = sk_hinges[k]; d = min(d, skn_seg(h, v.xy, v.zw)); } return d; }
${fb}
${all}

fn sk_put(s0: SkSurf, o: SknS) -> SkSurf { var s = s0; s.albedo = o.c; s.rough = o.r; s.metal = o.m; s.slope = o.sl; s.cavity = o.cav; s.selfShadow = o.sh; s.f0 = o.f0; s.aniso = o.an; return s; }
//                                                          
fn sk_steel0(c: SkCtx) -> SkSurf {
  var s = sk_from(c, skn_steel(c.q, c.gx, c.gy, c.fp, c.hull, select(skn_R, c.rad, c.hull), c.heat, c.soot));
  s.anisoDir = sk_b0; return s;
}
fn sk_tiles0(c: SkCtx) -> SkSurf {
  sk_taux = vec4f(0.1, 0, 0, 1);
  switch c.kind {
    case SK_ABL: { return sk_from(c, skn_abl(c.i, c.x, c.q, c.gx, c.gy, c.fp)); }
    case SK_WALL: { return sk_from(c, skn_wall(c.i, c.x, c.q, c.gx, c.gy, c.fp)); }
    case SK_FELT: { return sk_from(c, skn_felt(c.i, c.x, c.q, c.gx, c.gy, c.fp)); }
    case SK_CAP: { return sk_from(c, skn_cap(c.i, c.x, c.q, c.gx, c.gy, c.fp)); }
    default: {}
  }
  return sk_from(c, skn_tiles(c.q, c.gx, c.gy, c.fp, c.V2, c.L2, c.seed, c.lim, c.wrapN, c.mask, c.solid, c.heat, c.along));
}
fn sk_part1(c: SkCtx) -> SkSurf { var s = sk_tile_base(c); s.albedo = skn_TILE * 1.5; s.rough = select(0.6, skn_TR, c.kind == SK_CAP); return s; }
fn sk_feature0(c: SkCtx) -> SkSurf { if (c.steel) { return ${ownSteel ? 'sk_steel(c)' : 'sk_steel0(c)'}; } var s = sk_surf(c); s.albedo = vec3f(0.08, 0.075, 0.07); s.metal = 0.6; s.keep = 1.0; return s; }
fn skn_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  ${remap ? 'var' : 'let'} kind = x.user.x & 15u;${direct}${remap ? '\n  var ckind = false;\n  ' + remap : ''}
  let la = length(i.dpx); let lb = length(i.dpy);
  let fp = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 2e-4, 10.0);
  var ng = i.ng;
  //                                                                            
  let calm = saturate(skn_CALM) * max(mk_ss(0.003, 0.009, fp), mk_ss(0.008, 0.025, max(la, lb)));
  if (kind == ${K.solid}u${ownTiles ? ' && false' : ''}) { let sm = max(calm, mk_ss(0.006, 0.03, fp)); if (sm > 0.0) { ng = normalize(mix(ng, skn_hn(i.pos), sm)); } }
  let Ls = normalize(OF.sun.xyz * x.toWorld);
  var T = normalize(i.tangent - ng * dot(i.tangent, ng) + 1e-7);
  var B = cross(ng, T) * select(1.0, -1.0, dot(cross(ng, T), i.btan) < 0.0);
  var q = i.uv; var gx = i.duvx; var gy = i.duvy;
  var sm = mk_default_surf(ng);
  let part = kind == ${K.ptiles}u || kind == ${K.psteel}u;
  let fi = select(0, i32((x.user.x >> 4u) & 255u), part);
  let sub = select(0u, (x.user.x >> 12u) & 15u, part);   //                                                 
  var flapD = vec3f(9.0, 9.0, 9.0); var flapE = vec2f(0.0); var flapR = vec4f(0.6, 0.0, 0.0, 0.0); var flapS = vec4f(0.0);
  var framed = fi > 0 && fi <= skn_FLN && sub < 2u;
  let rad = length(i.pos.yz);
  let ownK = kind >= 12u;
  let onHull = kind == ${K.steel}u || (ownK && ((x.user.x >> 23u) & 1u) != 0u);
  if (onHull) {
    let a = skn_ang(i.pos);
    let th = atan2(i.pos.z, i.pos.y);
    B = vec3f(0.0, -sin(th), cos(th)); B = normalize(B - ng * dot(B, ng));
    T = normalize(cross(B, ng)); if (T.x < 0.0) { T = -T; }
    let ks = skn_R / max(rad, 0.3);
    q = vec2f(i.pos.x, a * skn_R);
    gx = vec2f(i.dpx.x, dot(i.dpx, B) * ks); gy = vec2f(i.dpy.x, dot(i.dpy, B) * ks);
  } else if (framed) {
    let b = (fi - 1) * 9; let O = skn_fl[b]; let Fd = skn_fl[b + 1]; let Fu = skn_fl[b + 2];
    let le = skn_fl[b + 3]; let te = skn_fl[b + 4]; let ro = skn_fl[b + 5]; let tr = skn_fl[b + 6]; let co = skn_fl[b + 7]; let ex = skn_fl[b + 8];
    let rel = i.pos - O.xyz; let Ax = vec3f(1, 0, 0);
    let pc = vec2f(rel.x, dot(rel, Fd.xyz));
    let dl = dot(le.xy, pc) + le.z; let dt = dot(te.xy, pc) + te.z; let dr = dot(ro.xy, pc) + ro.z;
    //                                                                                       
    var de = min(dl, dt); var en = select(te.xy, le.xy, dl < dt);
    var al = 0.0;
    let cv = pc - co.xy; let sg = sign(le.x * te.y - le.y * te.x);
    if ((le.x * cv.y - le.y * cv.x) * sg < 0.0 && (cv.x * te.y - cv.y * te.x) * sg < 0.0) {
      let l = max(length(cv), 1e-4); de = co.z - l; en = -cv / l;
      al = le.w - co.z + co.z * acos(clamp(dot(en, le.xy), -1.0, 1.0));
    } else if (dl < dt) { al = le.w - dt; } else { al = le.w + dl; }
    let face = dot(ng, Fu.xyz);
    let T0 = O.w * 0.5 * mix(1.0, te.w, saturate(dr / max(Fu.w, 0.1)));
    let rr = T0 * 1.15;
    //                                                         
    let uu = saturate(de / rr);
    let bend = rr * (asin(1.0 - uu) - (1.0 - uu)) * 0.8;
    q = pc - en * bend;
    let e3 = Ax * en.x + Fd.xyz * en.y;
    T = normalize(Ax - ng * dot(Ax, ng) + 1e-6); B = normalize(Fd.xyz - ng * dot(Fd.xyz, ng) + e3 * 1e-4 + Fu.xyz * 1e-5);
    let wgt = 1.0 - abs(face);
    gx = vec2f(i.dpx.x, dot(i.dpx, Fd.xyz)) - en * abs(dot(i.dpx, Fu.xyz)) * wgt; gy = vec2f(i.dpy.x, dot(i.dpy, Fd.xyz)) - en * abs(dot(i.dpy, Fu.xyz)) * wgt;
    flapD = vec3f(de - Fd.w, dr, de);
    flapE = vec2f(de - bend, al);
    flapR = vec4f(co.w, select(Fd.w, rr, face < 0.0 && ex.y > 0.5), ex.y, ex.z);
    flapS = tr;
    } else if ((i.flags & 1u) != 0u) {
    let an = abs(ng); var ax = 0u; if (an.y > an.x && an.y >= an.z) { ax = 1u; } else if (an.z > an.x) { ax = 2u; }
    let pi = mk_project(i, ax); q = pi.uv; gx = pi.duvx; gy = pi.duvy;
    T = normalize(pi.tangent - ng * dot(pi.tangent, ng) + 1e-6); B = normalize(pi.btan - ng * dot(pi.btan, ng) + 1e-6);
  }
  let lim = max(min(length(gx), length(gy)), 1e-5) * 10.0;
  gx *= min(1.0, lim / max(length(gx), 1e-8)); gy *= min(1.0, lim / max(length(gy), 1e-8));
  let V2 = vec3f(dot(V, T), dot(V, B), dot(V, ng)); let L2 = vec3f(dot(Ls, T), dot(Ls, B), dot(Ls, ng));

  var c: SkCtx; sk_b0 = B;
  c.kind = kind; c.tag = select((x.user.x >> 4u) & 0xffffu, u32(fi), part); c.far = ((x.user.x >> 20u) & 1u) != 0u; c.sub = sub; c.seed = x.user.y;
  ${o.mixed ? 'let skFar = c.far; ' : ''}c.dist = length(x.pos); c.farK = select(0.0, ${o.mixed ? 'smoothstep(6.0, 16.0, c.dist)' : '1.0'}, c.far);
  c.steel = kind == SK_STEEL || kind == SK_PSTEEL || kind == SK_OWN_STEEL || kind == SK_OWN_FEATURE_STEEL;
  c.hull = !part && (!ownK || onHull || kind == SK_OWN_TILES);
  c.pos = i.pos; c.ng = ng; c.T = T; c.B = B; c.V = V; c.L = Ls; c.V2 = V2; c.L2 = L2; c.dpx = i.dpx; c.dpy = i.dpy;
  c.q = q; c.gx = gx; c.gy = gy; c.fp = fp; c.scale = 1.0; c.rad = rad;
  c.heat = i.heat; c.soot = i.soot; c.lim = vec2f(-1e4, 1e4); c.mask = 63u; c.cutd = 1e3; c.cutn = vec2f(0, 1); c.along = i.pos.x;
  c.seams = 1.0; c.pitch = vec2f(skn_RING, skn_W0); c.flapD = flapD; c.flapE = flapE;
  c.uv = i.uv; c.vedge = i.edge; c.ao = i.ao; c.extra = x.extra; c.i = i; c.x = x;
  var stage = 0;   //                 
  switch kind {
    case SK_STEEL: { stage = 1; }
    case SK_OWN_STEEL: { stage = 1; if (!onHull) { c.seams = 0.0; skn_seams = 0.0; c.pitch = skn_pitch; } }
    case SK_OWN_TILES: {
      stage = 2; c.heat = skn_heat(i.pos); c.calm = calm; skn_calm = calm; c.solid = true;
      if (((x.user.x >> 22u) & 1u) != 0u) {
        let sc = max(x.extra.w, 0.2); skn_gk = 1.0 / sqrt(sc);
        ${marks}
        c.fp = fp / sc; c.scale = sc; c.lim = x.extra.yx; c.wrapN = i32(x.extra.z); c.mask = select(63u, u32(round(i.edge)) - 1u, i.edge >= 1.0 && i.edge <= 128.0);
      }
    }
    case SK_SHELL, SK_SOLID, SK_EDGE: {
      var mask = 127u;
      var sol = kind == SK_SOLID;
      if (${remap ? 'ckind' : 'false'}) { mask = 63u; } else if (kind == SK_EDGE) { if (i.edge > 4500.0) { skn_cutd = i.edge - 5000.0; skn_cutn = vec2f(-1.0, 0.0); } else { sol = i.edge > 2500.0; skn_cutd = i.edge - select(1000.0, 3000.0, sol); skn_cutn = vec2f(0.0, select(-1.0, 1.0, q.y > 0.0)); } } else { mask = u32(round(i.edge)) - 1u; }
      let sc = max(x.extra.w, 0.2);
      skn_gk = 1.0 / sqrt(sc);
      ${marks}
      skn_calm = calm;
      c.fp = fp / sc; c.scale = sc; c.lim = x.extra.yx; c.wrapN = i32(x.extra.z); c.mask = mask; c.solid = sol; c.heat = skn_heat(i.pos);
      c.cutd = skn_cutd; c.cutn = skn_cutn; c.calm = calm;
      stage = 2;
    }
    case SK_PTILES: {
      var sc = max(x.extra.x, 0.2);
      let hot = 1.0 - mk_ss(0.0, 1.5, flapD.z);
      var lim2 = vec2f(-1e4, 1e4); var off = vec2f(20.0);
      var swap = false;
      if (framed) {
        //                                                                            
        let band = flapR.y;
        if (sub == 1u || (flapR.z < 0.5 && flapR.w < 0.5 && flapD.z < band)) {
          sc = flapR.x; swap = true;
          q = vec2f(flapE.x - band, flapE.y); gx = vec2f(length(gx), 0.0); gy = vec2f(0.0, length(gy));
          off = vec2f(0.0, 20.0); lim2 = vec2f(-1e4, select(0.0, 0.3, sub == 1u));
          c.V2 = vec3f(V2.y, V2.x, V2.z); c.L2 = vec3f(L2.y, L2.x, L2.z); c.T = B; c.B = T;
        }
      }
      skn_calm = calm;
      c.q = q / sc + off; c.gx = gx / sc; c.gy = gy / sc; c.fp = fp / sc; c.scale = sc; c.seed = x.user.y + select(0u, 17u, swap);
      c.lim = lim2; c.heat = saturate(x.extra.y + 0.3 * hot + i.heat); c.along = q.x; c.calm = calm;
      stage = 2;
    }
    case SK_PSTEEL: {
      skn_seams = select(0.0, 0.6, x.extra.w > 0.5 && x.extra.w < 1.5);
      var qq = q + 7.0; var rot = vec2f(1.0, 0.0);
      if (framed) {
        //                                                                        
        rot = flapS.xy; let al2 = vec2f(-rot.y, rot.x);
        qq = vec2f(dot(rot, q) + flapS.z, dot(al2, q));
        gx = vec2f(dot(rot, gx), dot(al2, gx)); gy = vec2f(dot(rot, gy), dot(al2, gy));
        skn_pitch = vec2f(flapS.w, 0.0); skn_seg2 = select(40.0, 1.6, flapR.w > 0.5);
        c.T = T * rot.x + B * rot.y; c.B = B * rot.x - T * rot.y;
        c.V2 = vec3f(dot(rot, V2.xy), dot(al2, V2.xy), V2.z); c.L2 = vec3f(dot(rot, L2.xy), dot(al2, L2.xy), L2.z);
      } else if (sub == 4u) { skn_seams = 0.6; skn_pitch = vec2f(skn_RING, x.extra.x); skn_seg2 = 40.0; }
      c.q = qq; c.gx = gx; c.gy = gy; c.seams = skn_seams; c.pitch = skn_pitch;
      c.heat = max(max(i.heat, x.extra.y), (1.0 - mk_ss(0.0, 1.2, flapD.x)) * 0.8); c.soot = max(i.soot, x.extra.z * skn_SOOT);
      stage = 1;
    }
    case SK_ABL, SK_WALL, SK_FELT, SK_CAP: { stage = 3; c.heat = skn_heat(i.pos); }
    case SK_OWN_FEATURE, SK_OWN_FEATURE_STEEL: { stage = 4; }
    default: {}
  }
  ${
    custom
      ? `c.hn = skn_hn(i.pos); c.h = sk_h(i.pos); c.th = degrees(atan2(i.pos.z, i.pos.y)); c.edge = sk_edge(c.h); c.flow = sk_flow(c.h);
  { let a = atan2(i.pos.z, i.pos.y); let tg = vec3f(0.0, -sin(a), cos(a)); let ks = skn_R / max(rad, 0.3);
    c.hgx = vec2f(i.dpx.x, dot(i.dpx, tg) * ks); c.hgy = vec2f(i.dpy.x, dot(i.dpy, tg) * ks);
    let f3 = vec3f(c.flow.x, 0, 0) + tg * c.flow.y; c.flowq = normalize(vec2f(dot(f3, c.T), dot(f3, c.B)) + vec2f(1e-6, 0)); }`
      : ''
  }
  ${custom ? 'c.level = lod_level(); c.blend = lod_blend(); c.ldata = lod_data(); c.dense = c.level >= 0.0 || ((x.user.x >> 21u) & 1u) != 0u;' : ''}
  ${pre}
  var s = sk_surf(c);
  ${
    one
      ? `if (stage == 1) {
    ${gate('sk_steel', 's = sk_steel(c);')}
    ${over('sk_steel_over')}
    ${dS}
  } else if (stage == 2) {
    ${gate('sk_tiles', 's = sk_tiles(c);')}
  } else if (stage == 3) {
    if (kind == SK_ABL) { ${gate(part3('sk_ablative'), `s = ${part3('sk_ablative')}(c);`)} }
    else if (kind == SK_CAP) { ${gate(part3('sk_tile_cap'), `s = ${part3('sk_tile_cap')}(c);`)} }
    else { ${gate(part3('sk_tile_side'), `s = ${part3('sk_tile_side')}(c);`)} }
  } else if (stage == 4) {
    ${H('sk_feature') ? gate('sk_feature', 's = sk_feature(c);') : 's = sk_feature0(c);'}${H('sk_dense_own') ? ' if (c.tag >= 100u) { ' + gate('sk_dense_own', 's = sk_dense_own(c);') + ' }' : ''}
    ${dF}
  } else { s.albedo = vec3f(0.08, 0.075, 0.07); s.rough = 0.6; s.metal = 0.6; }
  if (stage == 2 || stage == 3) { ${over('sk_tiles_over')} ${dT} }
  if (stage >= 1 && stage <= 3) { ${feat} }
  if (stage == 1 || (stage == 4 && c.steel)) { ${wS} }
  else if (stage == 2 || stage == 3 || stage == 4) { ${wT} }
  ${shift ? `if (stage == 1) { ${shift} }` : ''}
`
      : `  if (stage == 1) {
    ${ownSteel ? gate('sk_steel', 's = sk_steel(c);') : 's = sk_steel0(c);'}
    ${over('sk_steel_over')}
    ${dS}
    ${feat}
    ${wS}
    ${ownSteel ? '' : `if (kind == SK_PSTEEL) { s.rough += ${f(L.flapRough)} - skn_SR; if (x.extra.x > 0.0 && sub != 4u) { s.rough = mix(s.rough, x.extra.x, 0.7); } }`}
    ${shift}
  } else if (stage == 2) {
    ${ownTiles ? gate('sk_tiles', 's = sk_tiles(c);') : 's = sk_tiles0(c);'}
    ${over('sk_tiles_over')}
    ${dT}
    ${over('sk_features')}
    ${wT}
  } else if (stage == 3) {
    if (kind == SK_ABL) { ${gate(part3('sk_ablative'), `s = ${part3('sk_ablative')}(c);`)} }
    else if (kind == SK_CAP) { ${gate(part3('sk_tile_cap'), `s = ${part3('sk_tile_cap')}(c);`)} }
    else { ${gate(part3('sk_tile_side'), `s = ${part3('sk_tile_side')}(c);`)} }
    ${over('sk_tiles_over')}
    ${dT}
    ${over('sk_features')}
    ${wT3}
  } else if (stage == 4) {
    ${H('sk_feature') ? gate('sk_feature', 's = sk_feature(c);') : 's = sk_feature0(c);'}${H('sk_dense_own') ? ' if (c.tag >= 100u) { ' + gate('sk_dense_own', 's = sk_dense_own(c);') + ' }' : ''}
    ${dF}
    if (c.steel) { ${wS} }
    ${wTiles ? 'if (!c.steel) { ' + wT + ' }' : ''}
  } else { s.albedo = vec3f(0.08, 0.075, 0.07); s.rough = 0.6; s.metal = 0.6; }
`
  }  ${dP}
  ${clay}
  sm.albedo = clamp(s.albedo * ${carried.steel || carried.tiles ? `select(i.tint, vec3f(1.0), ${[carried.steel && 'c.steel', carried.tiles && '!c.steel'].filter(Boolean).join(' || ')})` : 'i.tint'}, vec3f(0.0), vec3f(0.95));
  sm.rough = clamp(s.rough, ${f(rmin)}, 1.0); sm.metal = saturate(s.metal); sm.cavity = saturate(s.cavity); sm.f0 = s.f0;
  sm.sheen = s.sheen; sm.coat = s.coat; sm.coatRough = s.coatRough;
  let g3 = c.T * s.slope.x + c.B * s.slope.y;
  sm.n = normalize(s.n - (g3 - s.n * dot(g3, s.n)));
  let nv = dot(sm.n, V); if (nv < 0.03) { sm.n = normalize(sm.n + V * (0.03 - nv)); }
  sm.anisoDir = s.anisoDir; sm.aniso = s.aniso;
  if (c.steel && !SK_MIRROR${carried.steel ? ' && false' : ''}) {
    //                                                                                                         
    //                                                                                                        
    let nl = dot(sm.n, Ls);
    var body = select(${f(L.steelBody)}, ${f(L.flapBody)}, !c.hull);
    if (nl > 0.0 && ${f(L.steelLobe)} > 0.0) {
      let Hh = normalize(Ls + V);
      let sw = skn_swell * 7.0;
      let ht = dot(Hh, B); let hb = dot(Hh, T);
      let main = exp(-(ht * ht) / 0.36 - (hb * hb) / 0.05);
      let t2 = ht + sw.y; let b2 = hb + sw.x;
      let tail = exp(-(t2 * t2) / 0.5 - (b2 * b2) / 0.9);
      let shape = 0.3 + 1.5 * exp(-(t2 * t2) / 0.045) + 0.25 * exp(-(t2 - 0.45) * (t2 - 0.45) / 0.02);
      body += ${f(L.steelLobe)} * 0.19 * tail * shape * (1.0 - 0.85 * main) * skn_tone * mk_ss(0.0, 0.3, nl);
    }
    sm.metal = min(sm.metal, 1.0 - min(body, 0.26));
    //                                                           
    let hi = max(sm.albedo.r, max(sm.albedo.g, sm.albedo.b)); let lo = min(sm.albedo.r, min(sm.albedo.g, sm.albedo.b));
    let satn = (hi - lo) / max(hi, 1e-3);
    if (satn > 0.24) { sm.albedo = mix(vec3f(hi), sm.albedo, 0.24 / satn); }
  }
  ${anyC ? `if (${isC}) { sm.rough = clamp(s.rough, 0.02, 1.0); sm.height = sk_ch; }` : ''}
  var res = ofm_out(i, x, sm);
  res.selfShadow = saturate(s.selfShadow);
  res.occl *= s.occl; res.emit += s.emit;
  if ((stage == 2 || stage == 3) && s.keep < 1.0) {
    res.selfShadow = 1.0 - (1.0 - res.selfShadow) * skn_keep(sm.n, V, Ls, max(sm.albedo.g / skn_lift, 0.01), sm.rough, s.keep) * mix(1.0, 1.0 / skn_lift, 0.8);
    res.occl *= mix(0.55, 0.8, saturate(dot(sm.n, V) * 1.5)) * mix(1.0, min(1.25, 0.6 + 0.6 * skn_GLOW), skn_calm);
  }
  return res;
}
`;
  if (o.report)
    o.report.old = [
      !ownSteel && 'steel',
      !ownTiles && 'tiles',
      oldWS && 'weathering on steel',
      oldWT && 'weathering on tiles',
      oldF && 'features',
    ].filter(Boolean);
  return body;
}
export const hookCode = (src) => {
  const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
  if (!src.includes(KEY) || src.includes('fn skn_next(')) return src;
  return src.replace(
    KEY,
    `${KEY}
  if ((x.user.x >> 24u) == ${GATE}u && !ofm_special(x)) { return skn_eval(i, V, x); }
  return skn_next(i, V, x);
}
fn skn_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
  );
};
