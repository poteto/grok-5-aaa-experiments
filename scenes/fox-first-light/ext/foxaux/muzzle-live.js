let M = null;
const log = { hit: [], miss: [] };
const f = (v) => {
  const x = Number.isFinite(+v) ? +v : 0;
  return (Math.abs(x) < 1e-9 ? 0 : x).toFixed(6);
};
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`,
  v2 = (a) => `vec2f(${a.slice(0, 2).map(f).join(', ')})`,
  v4 = (a) => `vec4f(${a.map(f).join(', ')})`;

function lipCode(L, N) {
  const n = L.tab.length;
  let y0 = 1e9,
    y1 = -1e9;
  for (const t of L.tab) {
    y0 = Math.min(y0, t[0]);
    y1 = Math.max(y1, t[0]);
  }
  const a = L.tab[0],
    b = L.tab[4],
    slope = (b[0] - a[0]) / (((L.x1 - L.x0) * 4) / (n - 1));
  const s = L.soft;
  const pb = N.bot,
    pf = L.front;
  return /* wgsl */ `
var<private> fxmK: f32 = 0.0;
var<private> fxmK2: vec2f = vec2f(0.0);
fn fxmTab(x: f32) -> vec4f {
  var T = array<vec4f, ${n}>(${L.tab.map(v4).join(', ')});
  let q = clamp((x - ${f(L.x0)}) / ${f((L.x1 - L.x0) / (n - 1))}, 0.0, ${f(n - 1.001)});
  let i = i32(q); return mix(T[i], T[i + 1], q - f32(i));
}
fn fxmLipY(x: f32) -> f32 { return fxmTab(x).x + min(x - ${f(L.x0)}, 0.0) * ${f(slope)}; }
// stops taken off at rest point r; j is a per-hair random in 0..1
fn fxmLip(r: vec3f, j: f32) -> f32 {
  if (r.x < ${f(L.x0 - 0.006)} || r.y < ${f(y0 - 0.014)} || r.y > ${f(Math.max(y1, pb[1]) + 0.01)}) { return 0.0; }
  let T = fxmTab(r.x); let az = abs(r.z);
  let reach = (1.0 - smoothstep(0.006, 0.013, abs(az - T.y) - select(0.0, 0.004, r.x > ${f(L.x1 - 0.012)}))) * smoothstep(${f(L.x0 - 0.004)}, ${f(L.x0 + 0.002)}, r.x);
  var k = 0.0;
  if (reach > 0.0 && T.z > 0.0) {
    let sd = select(3.1, 17.3, r.z < 0.0);
    let g = vnoise3(vec3f(r.x * 210.0, sd, 1.7)) - 0.5;
    let g2 = vnoise3(vec3f(r.x * 380.0, r.y * 260.0, sd + 5.0)) - 0.5;
    let w = T.w * (1.0 + ${f(0.7 * L.brk)} * g);
    let h = r.y - T.x + w * (0.5 * g2 + 0.6 * (j - 0.5)) * ${f(L.brk)};
    let band = select(1.0 - smoothstep(w * ${f(Math.max(0, 1 - 0.5 * s))}, w * ${f(1 + 0.9 * s)}, -h), 1.0 - smoothstep(w * ${f(Math.max(0, 1 - 0.6 * s))}, w * ${f(1 + 0.5 * s)}, h), h > 0.0);
    let veil = 1.0 - ${f(0.35 * Math.min(L.brk, 1.5))} * smoothstep(0.05, 0.3, -g);
    let hair = mix(1.0, 0.7 + 0.6 * fract(j * 7.31), ${f(Math.min(1, L.brk))});
    let hu = (h + 2.2 * w) / (2.2 * w); let under = exp(-hu * hu) * (1.0 - smoothstep(-w, 0.0, h));
    k = (${f(L.dark)} * band * veil * hair + ${f(L.shade)} * under) * T.z * reach;
  }
  ${
    N.phil > 0
      ? `{
    let A = ${v2(pb)}; let B = ${v2(pf)}; let d = B - A; let t = clamp(dot(r.xy - A, d) / max(dot(d, d), 1e-8), 0.0, 1.0);
    let e = length(r.xy - A - d * t);
    k = max(k, ${f(1.4 * N.phil)} * (1.0 - smoothstep(0.0002, 0.0016, az + 0.0005 * (j - 0.5))) * (1.0 - smoothstep(0.002, 0.005, e)) * mix(1.0, 0.6, t));
  }`
      : ''
  }
  return k;
}
`;
}

function noseCode(N) {
  const T = N.tail;
  let seg = '';
  for (let i = 0; i < T.length - 1; i++)
    seg += `  { let A = ${v2(T[i])}; let B = ${v2(T[i + 1])}; let e = B - A; let w = saturate(dot(p - A, e) / dot(e, e)); let dd = length(p - A - e * w) - mix(${f(T[i][2])}, ${f(T[i + 1][2])}, w); if (dd < d) { d = dd; t = mix(${f(T[i][3])}, ${f(T[i + 1][3])}, w); } }\n`;
  const k = N.k;
  return /* wgsl */ `
// x: opening of the nostril 0..1, y: central groove, z: rim round the nostril
fn fxmNose(r: vec3f) -> vec3f {
  let q = (r - ${v3(N.c)}) / ${f(N.mm)};
  let x = dot(q, ${v3(N.x)}); let y = dot(q, ${v3(N.y)}); let az = abs(q.z);
  let back = max(${f(N.xb)} - x, 0.0) * smoothstep(${f(0.45 * N.hw)}, ${f(0.85 * N.hw)}, az);
  let p = vec2f(az + 0.7 * back, y);
  let o = p - ${v2(N.nc)};
  var d = length(vec2f((o.x * 0.939373 - o.y * 0.342898) / 0.95, (o.x * 0.342898 + o.y * 0.939373) / 1.15)) - ${f(N.nr)}; var t = 0.0;
${seg}  let hole = (1.0 - smoothstep(${f(-0.7 * k)}, ${f(0.5 * k)}, d)) * ${f(N.on)} * mix(1.0, 0.6, smoothstep(0.2, 1.0, t));
  let rd = (d - ${f(1.0 * k)}) / ${f(1.2 * k)}; let rim = exp(-rd * rd) * ${f(N.on)};
  let yn = y / ${f(N.hh)};
  let gw = ${f(0.7 * k)} + ${f(0.4 * k)} * (1.0 - smoothstep(-1.0, 0.0, yn));
  let g = exp(-az * az / (gw * gw)) * (1.0 - smoothstep(0.1, 0.75, yn)) * ${f(Math.min(1.5, N.groove))};
  return vec3f(hole, saturate(g), rim);
}
`;
}

function code(src, label) {
  if (!M || (label !== 'heroStrand' && label !== 'heroBody') || src.includes('fn fxmLip(')) return src;
  const L = M.lip,
    N = M.nose,
    strand = label === 'heroStrand';
  let c = src;
  const may = (a, b, tag) => {
    const ok = typeof a === 'string' ? c.includes(a) : a.test(c);
    if (ok) {
      c = c.replace(a, typeof b === 'string' ? () => b : b);
      log.hit.push(label + ':' + tag);
    } else log.miss.push(label + ':' + tag);
    return ok;
  };
  const lit = /fn lit\((\w+): vec3f, (\w+): vec3f\) -> Lit \{/.exec(c);
  if (!lit || !c.includes('fn vnoise3(') || !c.includes('var<private> gSnow')) {
    log.miss.push(label + ':lit');
    return src;
  }
  let set = false;
  if (strand) {
    const qi = c.indexOf('var qc'),
      li = c.lastIndexOf('for (var i = 0u; i < Mm; i++)', qi);
    const call = /let l = shadeFur\(/.exec(c);
    if (qi > 0 && li > 0 && call && ['let anr ', 'let kind ', 'fn rpt(', 'let seed '].every((s) => c.includes(s))) {
      const at = call.index;
      c = c.slice(0, at) + 'fxmK = mix(fxmK2.x, fxmK2.y, t); ' + c.slice(at);
      c =
        c.slice(0, li) +
        `fxmK2 = vec2f(0.0); if (kind == 0u && anr.x > ${f(L.x0 - 0.03)}) { fxmK2 = vec2f(fxmLip(anr + rpt(h1.w + 1u).o, seed), fxmLip(anr + rpt(h1.w + K - 1u).o, seed)); }\n  ` +
        c.slice(li);
      set = true;
      log.hit.push(label + ':set');
    } else log.miss.push(label + ':set');
  } else {
    set = may(
      /(var C = i\.c\.rgb; let ao = i\.c\.a;)/,
      (m) => m + ' if (id == 0u) { fxmK = fxmLip(i.r, 0.5); }',
      'set',
    );
  }
  if (set) {
    c = c.replace(
      lit[0],
      () => `${lipCode(L, N)}${strand ? '' : noseCode(N)}
fn lit(d: vec3f, a: vec3f) -> Lit { var o = fxmLit0(d, a); if (fxmK > 0.0 && u.light.w < 0.5) { o.c *= exp2(-fxmK * (1.0 - 0.7 * gSnow)) * mix(vec3f(1.0), vec3f(1.04, 0.99, 0.96), saturate(fxmK * 0.5)); } return o; }
fn fxmLit0(${lit[1]}: vec3f, ${lit[2]}: vec3f) -> Lit {`,
    );
    if (c.includes('fn cfFace(')) {
      may(/let lip = cfG\(\(n\.y - lipY\)[^;]*;/, 'let lip = 0.0;', 'hostLip');
      if (c.split('let lipY = -0.010 - 0.24 * (n.x + 0.008);').length > 1) {
        c = c.split('let lipY = -0.010 - 0.24 * (n.x + 0.008);').join('let lipY = fxmLipY(r.x) - u.nose.y;');
        log.hit.push(label + ':lipY');
      }
    }
  }
  if (strand || !set) return c;
  if (
    may(
      'let cell = 0.0007; let loc = i.r - u.nose.xyz;',
      `let cell = ${f(N.cell)}; let loc = i.r - u.nose.xyz; let fxN = fxmNose(i.r);`,
      'cell',
    )
  ) {
    may(
      'let det = ss(cell * 1.3, cell * 0.35, fp);',
      `let det = ss(cell * 1.6, cell * 0.4, fp) * ${f(Math.min(1.5, N.relief))} * (1.0 - fxN.x);`,
      'det',
    );
    may('* (1.1 * det * (1.0 - 0.5 * dome))', '* (1.1 * det * (1.0 - 0.5 * dome))', 'bump');
    may(
      'let w = saturate(wet * (0.45 + 0.9 * vnoise3(loc / 0.004 + 117.0)));',
      `let fxP = 0.65 * vnoise3(loc / 0.0045 + 117.0) + 0.35 * vnoise3(loc / 0.0016 + 31.0); let w = saturate(mix(wet, wet * (0.25 + 1.5 * smoothstep(0.42, 0.62, fxP)), ${f(Math.min(1, N.patch))}) + 0.25 * fxN.z * wet) * (1.0 - fxN.x);`,
      'wet',
    );
    may(
      'let base = C * groove * (0.85 + 0.3 * cid);',
      'let base = C * groove * (0.85 + 0.3 * cid) * (1.0 - 0.75 * fxN.x) * (1.0 - 0.35 * fxN.y);',
      'base',
    );
    may(
      'let wr = clamp(0.16 + fp * 160.0, 0.16, 0.3);',
      `let wr = clamp(mix(0.3, mix(0.24, 0.11, w), saturate(det)) + fp * 60.0, 0.1, 0.34);`,
      'rough',
    );
    may('* groove * (0.6 + 0.8 * w) * ao);', '* groove * (0.25 + 1.6 * w) * ao);', 'spec');
    may('skyN * (fr * open * (0.8 + 0.6 * w));', 'skyN * (fr * open * (0.6 + 1.0 * w));', 'sky');
    may(
      /(let l = lit\(o \* sqrt\(u\.n1\.z\))/,
      (m) => `{ let fxo = (1.0 - 0.8 * fxN.x) * (1.0 - 0.4 * fxN.y) * ${f(N.gain)}; o *= fxo; a *= fxo; } ` + m,
      'occ',
    );
  }
  return c;
}

export const live = {
  prepare(P, spec) {
    M = spec?.fx?.foxaux?.muzzle || null;
    log.hit = [];
    log.miss = [];
  },
  code,
  attach(I) {
    const inf = I?.spec?.fx?.foxaux?.info;
    if (inf?.muzzle)
      inf.muzzle.live = log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : '');
    if (I?.world) I.world.foxMuzzle = log;
  },
};
