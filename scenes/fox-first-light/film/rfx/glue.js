import { COMMON } from './common.js';
import { BARK_IO, SNOW_IO } from './hooks.js';
import { keepOf, keepPatch, SOFT, HOSTN, SNOWPX } from './keep.js';
import { sampleWGSL, rangeWGSL, F } from './pool.js';

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const declared = (s) =>
  [...strip(s).matchAll(/(?:^|[;}\n])\s*(?:fn|const|struct|alias|override|var(?:<[^>]*>)?)\s+([A-Za-z_]\w*)/g)].map(
    (m) => m[1],
  );

export function applyCode(M, tag, maps) {
  let A = M.APPLY || '',
    G = M.GEN || '';
  const own = new Set(declared(A));
  const need = declared(G).filter((n) => !own.has(n) && new RegExp(`(?<![.\\w])${n}\\b`).test(strip(A)));
  if (!need.length) return A;
  let code = G + '\n' + A;
  code = code.replace(/(?<![.\w])detail\b/g, `txg_${tag}_detail`).replace(/(?<![.\w])st_map\b/g, `txg_${tag}_map`);
  return (
    `fn txg_${tag}_map(k: u32, p: vec2f) -> vec4f { return ${maps ? 'textureSampleLevel(hwG, repeatSmp, p, i32(k), 0.0)' : 'vec4f(0.5)'}; }\n` +
    code
  );
}

const rep = (s, a, b) => {
  if (!s.includes(a)) throw new Error('missing ' + a);
  return s.replace(a, () => b);
};

export function barkPatch(code, mats, L) {
  const depth = [0, 1, 2, 3].map((p) => F(mats.find((m) => m.parts.includes(p))?.M.SPEC.depth || 0.01));
  const alt = [0, 1, 2, 3].map((p) => {
    const m = mats.find((m) => m.parts.includes(p));
    return (m?.parts.find((q) => q !== p) ?? p) + 'u';
  });
  const grp = [0, 1, 2, 3].map(
    (p) =>
      Math.max(
        0,
        mats.findIndex((m) => m.parts.includes(p)),
      ) + 'u',
  );
  const call = mats
    .map((m) => `if (${m.parts.map((p) => `part == ${p}u`).join(' || ')}) { o = ${m.fn}(s, part, H); }`)
    .join(' else ');
  const soft = mats.some((m) => /\.soft\b/.test(strip(m.M.APPLY)));
  code = keepPatch(
    code,
    [0, 1, 2, 3].map((p) => {
      const m = mats.find((q) => q.parts.includes(p));
      return m
        ? { keep: keepOf(m.M.SPEC, p, m.parts), reach: m.M.SPEC.reach || 0.008, lod: m.M.SPEC.hostLod ?? 5 }
        : null;
    }),
    'select(0.0, txh_h(0u).x, i.txi > 0u)',
  );
  const head =
    COMMON +
    SOFT +
    BARK_IO +
    sampleWGSL(2, 6, L) +
    rangeWGSL +
    mats.map((m) => applyCode(m.M, m.tag, true)).join('\n') +
    `
fn txh_apply(s: TxS, part: u32, H: TxHost) -> TxOut { var o = tx_out(H); ${call} return o; }
`;
  code = rep(
    code,
    '@interpolate(flat) lv: f32,',
    '@interpolate(flat) lv: f32, @location(12) @interpolate(flat) txi: u32,',
  );
  code = rep(
    code,
    '@builtin(instance_index) ii: u32) -> HwVO {',
    `@builtin(instance_index) ii: u32, @builtin(vertex_index) txv: u32) -> HwVO {`,
  );
  code = rep(
    code,
    'o.gb = v.gb; o.gc = v.gc; o.gu = v.gu;',
    'o.gb = v.gb; o.gc = v.gc; o.gu = v.gu; o.txi = txh_item(txv, v.gu.x > 400.0 || (v.e.w > 0.985 && v.e.w < 0.995) || (v.e.w > 0.712 && v.e.w < 0.73));',
  );
  code = rep(code, '@fragment fn hwFs(', head + '\n@fragment fn hwFs(');
  code = rep(code, 'var gThrough = vec3f(0.0);', 'var txL = -1; var txH = 0.5; var gThrough = vec3f(0.0);');
  code = code.split('gPale = G.pale;').join('gPale = G.pale; txL = G.layer; txH = G.h;');
  return rep(
    code,
    'wrap = max(wrap, 0.25 * (1.0 - snow));',
    `{
    if (txL >= 0 && i.txi > 0u && txh_b[0].x != 0u) {
      let fa = length(ux); let fb = length(uy);
      let foot = max(min(fa, fb), max(fa, fb) * 0.25);
      let dead = smoothstep(0.5, 0.7, i.e.w);
      var part = u32(txL / 2); if (part == 0u && dead > 0.5) { part = 3u; }
      var dp = array<f32, 4>(${depth.join(', ')});
      let lf = foot;
      var s = tx_none();
      if (foot < txh_h(3u)[part]) {
        if (txh_h(1u).w > 0.5) { var gr = array<u32, 4>(${grp.join(', ')}); s = txh_sample(i.txi * 2u + gr[part], part, i.gu, foot, lf, dp[part]); }
        else {
          s = txh_sample(1024u + i.txi * 4u + part, part, i.gu, foot, lf, dp[part]);
          if (s.k <= 0.0) { var al = array<u32, 4>(${alt.join(', ')}); let a2 = al[part]; if (a2 != part) { s = txh_sample(1024u + i.txi * 4u + a2, a2, i.gu, foot, lf, dp[a2]); } }
        }
      }
      if (s.k > 0.0) {
        let lt = vec3f(dot(L, T), dot(L, B), dot(L, ng));
        let H = TxHost(alb, ao, rough, vis, gShade, snow, gFrost, txH, foot, lt, vec3f(dot(V, T), dot(V, B), dot(V, ng)), i.gb.y * 2.0, dead, wp, ${soft ? 'txk_soft(alb, i.gu, txL, ux, uy)' : 'alb'});
        let o = txh_apply(s, part, H);
        alb = o.alb; ao = o.ao; rough = o.rough; vis = o.vis; gShade = o.shade;
        ${HOSTN}
        n = normalize(n + T * o.tn.x + B * o.tn.y);
        if (txh_h(0u).y > 0.5) { alb = mix(alb, txh_tint(txh_lev), 0.7); }
      } else if (txh_h(0u).y > 1.5 && foot < txh_h(3u)[part]) { alb = vec3f(1.0, 0.0, 1.0); }
    }
  }
  wrap = max(wrap, 0.25 * (1.0 - snow));`,
  );
}

export function snowField(M, L, bold = true) {
  const bs = bold
    ? `bsW, bsD, bsF, ${/\.lane\b/.test(strip(M.APPLY)) ? 'bs_path(p)' : '8.0'}`
    : '0.0, vec4f(0.0), vec2f(0.0), 8.0';
  const d = F(M.SPEC.depth || 0.01);
  return {
    wgsl:
      COMMON +
      SNOWPX +
      SNOW_IO +
      sampleWGSL(2, 16, L) +
      applyCode(M, 'sn', false) +
      '\nvar<private> txh_g: vec2f = vec2f(1.0);\nvar<private> txh_d: vec3f = vec3f(1.0);\n',
    at: {
      detail: `if (tx_px(dist) < ${F(M.SPEC.reach || 0.008)} && txh_b[0].x != 0u) {
  let txf = tx_snowfoot(dist, v, gb0);
  if (txf < ${F(M.SPEC.reach || 0.008)}) {
  let txp = select(0u, 1u, dist01 > 0.5);
  let txl = txf;
  var txs = txh_sample(txp, txp, p, txf, txl, ${d});
  if (txs.k <= 0.0 && txp == 1u) { txs = txh_sample(0u, 0u, p, txf, txl, ${d}); }
  if (txs.k > 0.0) {
    let txo = sn_apply(txs, TxSnow(gDet, gDetSoft, gLm, gb0, lvis, keep, dist01, txf, l, v, p, aux, ${bs}, tx_px(dist)));
    gDet = txo.gDet; gDetSoft = txo.gDetSoft; lvis = txo.lvis; txh_g = vec2f(txo.gain, txo.sunGain); ${bold ? 'bsF *= txo.fine;' : ''}
    if (txh_h(0u).y > 0.5) { txh_d = mix(vec3f(1.0), txh_tint(txh_lev), 0.7); }
  } else if (txh_h(0u).y > 1.5 && txf < txh_h(3u)[txp]) { txh_d = vec3f(1.0, 0.0, 1.0); }
  }
  }`,
      end: `if (txh_g.x != 1.0 || txh_g.y != 1.0) { amb *= txh_g.x; sunL *= txh_g.y; }
  if (txh_d.x != 1.0 || txh_d.y != 1.0) { amb *= txh_d; sunL *= txh_d; }`,
    },
  };
}
