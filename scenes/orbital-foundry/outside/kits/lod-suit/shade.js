//
//
//

const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
const f4 = (v) => (+v).toFixed(4);
export const ST = (globalThis.__denseSuitShade ||= { on: false });

const IS = '((x.user.x >> 24u) == 111u && (x.user.x & 15u) >= 1u && (x.user.x & 15u) <= 4u)';

export const LOOK = {
  slope: 1.2,
  cap: 0.8,
  cast: 0.35,
  reach: 1.0,
  soft: 1.8,
  cav: 0.32,
  cavSun: 0.08,
  tone: 0.07,
  lift: 0.03,
  fine: 0.2,
  seam: 0.5,
  band: 0.3,
  dim: 0.35,
  graze: 0.75,
  steps: 8,
};

//
function code(c) {
  return `${KEY}
  var dsu_i = i;
  let dsu_on = ${IS};
  let dsu_dense = dsu_on && i.edge > 6.0 && i.edge < 43.0;
  var dsu_lv = 0.0; var dsu_clay = dsu_on && ${c.clay ? 'true' : 'false'};
  if (dsu_on && i.edge >= 43.0 && i.edge < 48.0) { dsu_clay = true; dsu_i.edge = saturate(i.edge - 44.0); }
  if (dsu_dense) {
    var e = i.edge - 6.0;
    if (e > 19.0) { dsu_clay = true; e -= 20.0; }
    dsu_lv = floor(e / 4.0); dsu_i.edge = saturate(e - dsu_lv * 4.0 - 2.0) + ${f4(c.mark)};
  }
  let dsu_form = dsu_on && i.edge > 59.0 && i.edge < 69.0;
  if (dsu_form) { dsu_i.edge = 4.2; dsu_i.ao = 1.0; }
  var o = dsu_next(dsu_i, V, x);
  if (dsu_form) {
    let tone = clamp((i.edge - 64.0) / 4.0, -1.0, 1.0);
    o.selfShadow = max(o.selfShadow, saturate(i.ao));
    o.occl = saturate(o.occl * (1.0 + min(tone, 0.0)));
    o.s.albedo = min(o.s.albedo * (1.0 + tone), vec3f(1.0));
  }
  if (dsu_clay) {
    o.s.albedo = vec3f(0.5); o.s.n = i.ng; o.s.rough = 0.8; o.s.sheen = 0.0; o.s.metal = 0.0; o.s.f0 = 0.04; o.emit = vec3f(0.0);
    o.occl = i.ao; o.selfShadow = 0.0;
  }
  ${c.debug ? `if (dsu_dense || (dsu_on && i.edge > 99.0 && i.edge < 102.0)) { var pl = array<vec3f, 4>(vec3f(0.9, 0.08, 0.06), vec3f(1.0, 0.45, 0.05), vec3f(0.95, 0.85, 0.1), vec3f(0.15, 0.75, 0.2)); o.s.albedo = pl[u32(min(dsu_lv, 3.0))]; }` : ''}
  return o;
}
`;
}

const SELF =
  'o.selfShadow = select(saturate(max(selfS * FAB_SHADE, 0.22 * saturate(S.cav) * FAB_SHADE)), 0.0, FAB_DEBUG == 4);';
const BMARK = '    bmark = select(t.w * smoothstep(0.05, 0.5, wear), t.w, lay < 5u || (lay > 5u && lay < 11u));';
const ALB = 'c *= 1.015 - 0.1 * S.cav * min(FAB_SHADE, 1.5);';

/*                                                                                                                        */
function sleeveEdits(c) {
  const L = { ...LOOK, ...c.look },
    [k0, k1] = c.keep || [1, 5];
  const steps = L.steps | 0;
  const scale = (n, f) => [
    new RegExp(`let ${n} = (select\\(1\\.0, 1\\.0 - geo, [^;]*);`),
    (m) => `let ${n} = (${m[1]}) * ${f};`,
  ];
  return [
    [
      'fn fab_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {',
      `var<private> dsf_k: f32;
fn dsf_h(t: vec4f, b: f32) -> f32 { return ((t.z - 0.5) + (t.w - 0.5) * b) * ${f4(c.range * 2)}; }
fn fab_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
    ],
    [
      /let wear = ([^;]*);/,
      (m) => `let dsf = i.ext.x >= 2.0 && role == 1u && i.edge > 99.5 && i.edge < 101.5 && i.ext.y < -0.5;
  let dsu = floor(max(-1.0 - i.ext.y, 0.0) * 0.5); let dsk = select(0.0, saturate(-1.0 - i.ext.y - dsu * 2.0), dsf); let dsq = floor(max(i.ext.x, 0.0) * 0.5); let dsb = select(0.0, saturate(i.ext.x - dsq * 2.0), dsf); let dsg = 0.5 + dsq * 0.1;
  dsf_k = dsk;
  let wear = select(${m[1]}, saturate(i.edge - 100.0), dsf);`,
    ],
    scale('gf', '(1.0 - dsk)'),
    scale('gs', `mix(1.0, ${f4(L.seam)}, dsk)`),
    scale('gt', `mix(1.0, ${f4(L.seam)}, dsk)`),
    //
    [
      /let inside = (smoothstep\(B\.y - 0\.01[^;]*);/,
      (m) => `var inside = ${m[1]};
        if (dsf_k > 0.0) { let lo = B.y + B.z * ${f4(k0)}; let hi = min(G.z, B.y + B.z * ${f4(k1)}); inside *= mix(1.0, smoothstep(lo - 0.01, lo - 0.004, vv) * (1.0 - smoothstep(hi + 0.004, hi + 0.01, vv)), dsf_k); }`,
      true,
    ],
    //
    [
      /m = inside \* (smoothstep\(0\.0, 1\.0, \(abs\(fab_wrapc[^;]*);/,
      (m) => `m = inside * mix(${m[1]}, 1.0, dsf_k); g *= mix(1.0, ${f4(L.band)}, dsf_k);`,
      true,
      true,
    ],
    [/let hb = Bd\.y \* m \* ([^;]*);/, (m) => `let hb = Bd.y * m * mix(${m[1]}, 1.0, dsf_k);`, true, true],
    ['var bmark = -1.0; var selfS = 0.0;', 'var bmark = -1.0; var selfS = 0.0; var dstone = 0.0;'],
    ['K.g = g0 * gf + g1;', `K.g = g0 * gf + g1 * mix(1.0, ${f4(L.fine)}, dsk);`],
    ['if (Ls.w > 0.0 && nl > 0.02', 'if (dsk < 1.0 && Ls.w > 0.0 && nl > 0.02'],
    [
      BMARK,
      `${BMARK}
    if (dsf) {
      let dl = (side + who * 2u) * 2u;
      let gx = i.duvx * sc; let gy = i.duvy * sc;
      let m0 = tx_layer(TX_dsuit_form, q, dl, gx, gy); let m1 = tx_layer(TX_dsuit_form, q, dl + 1u, gx, gy);
      // slopes ease where the sun grazes the cloth, so that it does not break into black and white
      let dkv = select(1.0, mix(${f4(L.graze)}, 1.0, smoothstep(0.05, 0.5, nl)), Ls.w > 0.0);
      var dg = ((m0.xy - 0.5) + (m1.xy - 0.5) * dsb) * (${f4(c.slope * 2 * L.slope)} * dkv * dsg);
      let dup = dsu * 0.1; let dcap = ${f4(L.cap)} * (1.0 + 0.6 * dup);
      let dgl = length(dg); if (dgl > dcap) { dg *= (dcap + dcap * 0.4 * (1.0 - exp((dcap - dgl) / (dcap * 0.4)))) / dgl; }
      let dc = clamp(((m1.z * 1.5 - 0.5) + (m1.w * 1.5 - 0.5) * dsb) * dsg * (1.0 + 0.6 * dup), -0.5, 1.0);
      let dlit = select(0.5, smoothstep(-0.1, 0.35, nl), Ls.w > 0.0);
      var dsh = 0.0;
      if (Ls.w > 0.0 && nl > -0.02 && nl < 0.95) {
        let dll = max(length(Ls.xy), 1e-3);
        let ddir = Ls.xy / dll; let drise = max(nl, 0.08) / dll; let h0d = dsf_h(m0, dsb) * dsg;
        var r = 0.0022 * ${f4(L.reach)};
        for (var k = 0; k < ${steps}; k++) {
          var dq = q + ddir * r * sc; dq.y = clamp(dq.y, 0.004, 0.996);
          //                               
          let ox = ddir.x * r;
          let dh = dsf_h(tx_layer(TX_dsuit_form, dq, dl, gx, gy), dsb) * dsg - h0d - ox * ox * 5.5 - drise * r;
          dsh = max(dsh, saturate((dh - 0.0006) / ((0.0012 + r * 0.12) * ${f4(L.soft)})));
          r = r * 1.32 + 0.0008;
        }
        dsh *= smoothstep(-0.02, 0.12, nl) * (1.0 - smoothstep(0.8, 0.95, nl));
      }
      let amb = mix(${f4(L.dim)}, 1.0, dlit);
      K.g += dg * dsk;
      K.cav = mix(K.cav, saturate(dc) * ${f4(L.cav)} * amb, dsk);
      K.crest = mix(K.crest, saturate(-dc * 2.0), dsk);
      selfS = mix(selfS, max(dsh * min(0.75, ${f4(L.cast)} * (1.0 + 0.9 * dup)), saturate(dc) * ${f4(L.cavSun)}), dsk);
      //                                                                                     
      let turn = select(0.0, -dot(dg, Ls.xy), Ls.w > 0.0);
      dstone = (clamp(turn, -0.8, 0.8) * ${f4(L.tone)} * (1.0 + 1.2 * dup) * dlit + ${f4(L.lift)}) * dsk;
    }`,
    ],
    [ALB, `${ALB} c *= 1.0 + dstone;`],
    [
      /var g = S\.g; let gl = length\(g\); if \(gl > ([\w.]+)\) \{ g \*= [\w.]+ \/ gl; \}/,
      (m) => `var g = S.g; let gl = length(g); let gcap = mix(${m[1]}, 1.8, dsk); if (gl > gcap) { g *= gcap / gl; }`,
    ],
    [SELF, SELF + '\n  if (dsf) { o.selfShadow = saturate(mix(o.selfShadow, selfS, dsk)); }'],
  ];
}

export function patchFabric(w, c) {
  if (!w.includes('fn fab_eval(') || w.includes('dsf_k')) return w;
  //
  const at = w.indexOf('fn fab_eval('),
    end = w.indexOf('\n}\n', at);
  if (end < 0) return w;
  let o = w.slice(at, end + 2),
    pre = w.slice(0, at);
  for (const [a, b, outer, opt] of sleeveEdits(c)) {
    const s = outer ? pre : o,
      m = typeof a === 'string' ? (s.includes(a) ? [a] : null) : a.exec(s);
    if (!m && opt) continue;
    if (!m) {
      if (!ST.missed) console.warn('[lod-suit] fabric shader not recognised:', String(a));
      ST.missed = true;
      ST.maps = false;
      return w;
    }
    const r = s.replace(m[0], () => (typeof b === 'function' ? b(m) : b));
    if (outer) pre = r;
    else o = r;
  }
  ST.maps = true;
  return pre + o + w.slice(end + 2);
}

function hookFabric(FS, c) {
  const d = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  if (!d || !d.configurable) return;
  let cur = d.value,
    last = null,
    out = null;
  const get = d.get ? () => d.get.call(FS) : () => cur;
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = get();
      if (typeof w !== 'string') return w;
      if (w !== last) {
        last = w;
        out = patchFabric(w, c);
      }
      return out;
    },
    set: (v) => {
      const t = typeof v === 'string' && out && out !== last ? v.replace(out, () => last) : v;
      if (d.set) d.set.call(FS, t);
      else cur = t;
    },
  });
}

//
//
function hookSole(body) {
  const call = 'return as_eval(i, V, x);';
  const put = (w) =>
    typeof w !== 'string' || !w.includes(call) || w.includes('fn dsl_eval(')
      ? w
      : w.replace(call, 'return dsl_eval(i, V, x);') +
        `\nfn dsl_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {\n  var o = as_eval(i, V, x);\n${body}  return o;\n}\n`;
  const wrap = (v) => {
    if (!v || v.__sole) return v;
    const w = { ...v, __sole: true };
    Object.defineProperty(w, 'wgsl', { configurable: true, enumerable: true, get: () => put(v.wgsl) });
    return w;
  };
  const d = Object.getOwnPropertyDescriptor(globalThis, '__surfFinish');
  if (d && !d.configurable) return;
  let own = d?.get ? undefined : d?.value,
    last,
    out;
  const get = () => {
    const v = d?.get ? d.get.call(globalThis) : own;
    if (v !== last) {
      last = v;
      out = wrap(v);
    }
    return out;
  };
  Object.defineProperty(globalThis, '__surfFinish', {
    configurable: true,
    enumerable: true,
    get,
    set: (v) => {
      if (v && v === out) v = last;
      if (d?.set) d.set.call(globalThis, v);
      else own = v;
    },
  });
}

export function install(c) {
  if (ST.on) return true;
  const FS = globalThis.__forgeSurf;
  if (!FS?.hook) return false;
  const h = FS.hook;
  FS.hook = (src) => {
    const s = h.call(FS, src);
    if (!s.includes(KEY) || s.includes('dsu_next')) return s;
    ST.hooked = true;
    return s.replace(KEY, () => `${code(c)}fn dsu_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`);
  };
  if (c.maps) {
    hookFabric(FS, c);
    void FS.wgsl;
  }
  if (c.sole) hookSole(c.sole);
  ST.on = true;
  return true;
}
