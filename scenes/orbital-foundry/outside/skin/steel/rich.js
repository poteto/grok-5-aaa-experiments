const richOf0 = (cfg) => {
  const v = cfg?.rich === undefined ? 1.5 : +cfg.rich;
  return Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
};

export const richOf = (cfg) => {
  const v = richOf0(cfg);
  return v > 0 ? v : richOf0({});
};

import { apply as x13h4Apply } from './x13h4-steel.js';
export const RW = { w: 4096, h: 1024 },
  RG = { w: 2048, h: 1024 };
/*mb:steel*/ let cache,
  __mbGone = false;
(globalThis.__mbQ ||= []).push([
  'steel',
  () => {
    const n = cache ? (RW.w * RW.h + RG.w * RG.h) * 4 : 0;
    __mbGone = !!cache;
    cache = undefined;
    return n;
  },
]);
export function unpack(buf) {
  if (cache?.welds.length && cache.grain.length) return cache;
  if (__mbGone) globalThis.__mb && globalThis.__mb.done && globalThis.__mb.again++;
  const b = new Uint8Array(buf),
    n = RW.w * RW.h,
    W = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++) {
    let v = 0;
    const o = c * n;
    for (let i = 0; i < n; i++) {
      v = i & 4095 ? (v + b[o + i]) & 255 : b[o + i];
      W[i * 4 + c] = v;
    }
  }
  const m = RG.w * RG.h,
    g = new Uint8Array(m),
    G = new Uint8Array(m * 4);
  for (let i = 0, v = 0; i < m; i++) {
    v = i & 2047 ? (v + b[n * 4 + i]) & 255 : b[n * 4 + i];
    g[i] = v;
  }
  for (let y = 0; y < RG.h; y++) {
    const r = y * 2048;
    for (let x = 0; x < 2048; x++) {
      const i = r + x,
        t = g[i] - 128,
        s = 128 + ((g[r + ((x + 3) & 2047)] - g[r + ((x - 3) & 2047)]) >> 2);
      G[i * 4] = 128;
      G[i * 4 + 1] = s < 1 ? 1 : s > 255 ? 255 : s;
      G[i * 4 + 2] = 128 - (t >> 1);
      G[i * 4 + 3] = 128 + (t >> 1);
    }
  }
  return (cache = { welds: W, grain: G });
}

export const RVAR = [
  [0.84, 0.8, 0.1, 0.1],
  [1.0, 1.3, -0.08, 0.45],
  [1.1, 1.6, 0.05, 0.8],
  [0.92, 2.0, -0.12, 0.25],
  [1.06, 0.7, 0.14, 0.6],
  [0.8, 1.2, 0.0, 0.0],
  [1.12, 1.0, -0.1, 0.95],
  [0.96, 1.7, 0.08, 0.35],
];
export function enrich(src, k, f) {
  const K = f(k),
    K1 = f(Math.min(1, k));
  const rep = (a, b) => {
    if (!src.includes(a)) throw new Error('rich: missing ' + a.slice(0, 40));
    src = src.replace(a, () => b);
  };
  const cut = (a, b, body) => {
    const i = src.indexOf(a),
      j = src.indexOf(b, i);
    if (i < 0 || j < 0) throw new Error('rich: missing ' + a.slice(0, 40));
    src = src.slice(0, i) + body + src.slice(j);
  };
  rep('lit: f32, core: f32 };', 'lit: f32, core: f32, tone: f32 };');
  rep('m.lit + w.lit, max(m.core, w.core));', 'm.lit + w.lit, max(m.core, w.core), m.tone + w.tone);');
  rep(
    'let show = mix(1.0, 0.06 + 1.0 * run * (0.7 + 0.5 * fine2), saturate(st_BRK));',
    `let show = mix(mix(1.0, 0.06 + 1.0 * run * (0.7 + 0.5 * fine2), saturate(st_BRK)), 0.8, ${K1});`,
  );
  rep(
    'let cw = max(hw, min(fd * 1.1, hw * 5.0));',
    `let cw = max(hw * ${f(1 + 0.05 * Math.min(1, k))}, min(fd * 1.25, hw * 5.0));`,
  );
  rep('let near = 1.0 - mk_ss(0.003, 0.007, fd);', 'let near = 1.0 - mk_ss(0.005, 0.011, fd);');
  rep('if (ad > 0.034 + fd * 2.0) { return o; }', 'if (ad > 0.038 + fd * 2.0) { return o; }');
  rep(
    'o.lit = select(fl, fl * glint, fl > 0.0);',
    `o.lit = mix(select(fl, fl * glint, fl > 0.0), fl, ${K1}) * (1.0 - ${f(Math.min(1, 2 * k))} * near);`,
  );
  cut(
    '  if (near > 0.0) {\n    var t = vec4f(0.0);',
    '  o.bead = saturate(cov * k * show);',
    `  var far = 1.0;
  if (near > 0.0) {
    let si = select(select(strip & 3, 4 + (strip & 1), strip >= 8), 6 + (strip & 1), strip >= 12);
    let sz = vec2f(2.4576, 0.6144);
    let uv = vec2f(a / 2.4576, (f32(si) + clamp(d / 0.0768 + 0.5, 0.04, 0.96)) / 8.0);
    let lim = vec2f(0.02, 0.008);
    let t = tx_sample(TX_skin_steel_welds, uv, clamp(vec2f(ga.x, gd.x) * 1.3, -lim, lim) / sz, clamp(vec2f(ga.y, gd.y) * 1.3, -lim, lim) / sz);
    let s = vec2f(st_s1(t.z), st_s1(t.y)) * 0.4;
    let sw = near * ${f(Math.min(1, 2 * k))};
    //                                                 
    let amp = near * mix(k, 1.0, 0.6) * ${f(1.3 * k)} * select(1.0, 0.75, strip >= 12 || seed == 911u);
    //                                                                      
    let side = select(-1.0, 1.0, key >= 0.0) * (0.7 + 0.3 * abs(key));
    let prof = clamp(u * 1.6, -1.0, 1.0) * (1.0 - 0.4 * u * u) * inside * (0.55 + 0.45 * res) * side;
    let rip = clamp(-s.x * 2.0, -1.0, 1.0) * (1.0 - mk_ss(0.0012, 0.003, fa));
    let tn = (st_s1(t.x) * 0.8 + select(0.36, 0.2, prof > 0.0) * prof + rip * 0.12) * amp;
    o.tone = tn / (1.0 + 0.5 * abs(tn));
    o.sl += s * 0.08 * amp;
    heat = mix(heat, t.w * 0.6, near);
    cov = mix(cov, t.w, sw);
    far = 1.0 - sw;
    o.lost *= 1.0 - near;
  }
  o.core = 0.0;
`,
  );
  rep('o.bead = saturate(cov * k * show);', 'o.bead = saturate(cov * k * mix(show, 0.15, 1.0 - far));');
  rep(
    'let w = clamp(0.1 + 0.55 * max(f.x / sp.x, f.y / sp.y), 0.12, 0.7);',
    `let w = clamp(${f(0.1 + 0.2 * Math.min(1, k))} + 0.55 * max(f.x / sp.x, f.y / sp.y), 0.12, 0.7);`,
  );
  cut(
    '    // dots are slightly lopsided, each its own way',
    '  }\n  let d = length(e);\n  let fm',
    `    let ph = B.w * 11.0 + r * 900.0 + s * 37.0;
    let qn = clamp(l / r, vec2f(-2.0), vec2f(2.0));
    //                                                                    
    let wp = 1.0 - mk_ss(0.0025, 0.005, len);
    let lc = l * vec2f(1.0 + 0.25 * wp * qn.y * sin(ph), 1.0) + wp * vec2f(0.1 * r * qn.y * qn.y * cos(ph), 0.14 * r * cos(ph * 1.7) * qn.x);
    cv = st_cap(lc, r, len, fl, long);
    let el = vec2f(l.x, l.y - clamp(l.y, -len, len));
    e = ac * el.x + ax * el.y;
    let rk = (1.0 - mk_ss(0.003, 0.007, max(fl.x, fl.y))) * ${K1};
    if (rk > 0.0) {
      let de = length(el) / r;
      cv *= mix(1.0, 1.12 - 0.3 * mk_ss(0.4, 1.2, de), rk);
      m.tone = -0.16 * (1.0 - mk_ss(0.8, 2.0, de)) * (1.0 - saturate(cv)) * rk * s * (0.5 + 0.7 * B.w) * ${f(Math.max(1, k))};
    }
`,
  );
  rep(
    'if ((id & 15) < 2) { ms = min(ms, 0.78 + 0.22 * fract(f32(id >> 4) * 0.618 + 0.3)); }',
    `if ((id & 15) < 2) { ms = min(ms, mix(0.78 + 0.22 * fract(f32(id >> 4) * 0.618 + 0.3), 1.15, ${K1})); }`,
  );
  rep('mk.lost * (1.0 - near), 0.0, n2.core * near);', 'mk.lost * (1.0 - near), 0.0, n2.core * near, n2.tone * near);');
  rep(
    '  let a2 = r * r;',
    `  alb *= clamp(1.0 + m.tone * k, 0.3, 1.4);
  r += saturate(-m.tone * 2.0) * 0.04;
  // part of the lit flank rides on sun scatter, which cast shadows cut
  sh += st_SCAT * 1.6 * saturate(m.tone * 6.0);
  let a2 = r * r;`,
  );
  rep('  let gs = vec2f(2.048, 1.024);\n  var gq', '  let gs = vec2f(1.024, 2.048);\n  var gq');
  rep(
    'tx_sample(TX_skin_steel_grain, gq * flip / gs + g.xy, gx * flip / gs, gy * flip / gs)',
    'tx_sample(TX_skin_steel_grain, (gq * flip).yx / gs + g.xy, (gx * flip).yx / gs, (gy * flip).yx / gs)',
  );
  src = src.replace(
    /let gs = vec2f\(2\.048, 1\.024\);([\s\S]*?)tx_sample\(TX_skin_steel_grain, (.*?)\);/g,
    (_, mid, args) =>
      'let gs = vec2f(1.024, 2.048);' +
      mid +
      'tx_sample(TX_skin_steel_grain, ' +
      args.replace(/(\w+(\.\w+)*|vec2f\([^)]*\)) \/ gs/g, '($1).yx / gs') +
      ');',
  );
  rep('var gsl = st_s(G.xy) * 0.02 * flip * gk;', `var gsl = st_s(G.xy) * ${f(0.002 * k)} * flip * gk;`);
  rep('gt * 0.045);', `gt * ${f(0.045 + 0.045 * k)} * (1.0 - 0.7 * saturate(m.cov + m.bead)));`);
  src = x13h4Apply(src);
  return src;
}
