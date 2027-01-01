import { holdLoad } from './wrap.js';

const ANCHOR = '  var d = vec3f(0.0); var v = vec3f(0.0);';
const f1 = (x) => (+x).toFixed(1);

export function fieldReadersKnown(surface, emit = '') {
  const strip = (s) => (s || '').replace(/\/\/[^\n]*/g, '');
  surface = strip(surface);
  emit = strip(emit);
  const count = (s, re) => (s.match(re) || []).length;
  if (/\bwaveCeil\(/.test(surface + emit)) {
    const need = [
      'for (var i = 0; i < 10; i++) {\n    c = max(c, fH(p + d * r) - m * r);\n    r = r * 1.38 + 1.0;',
      'let m = max(L.y, 0.02) / hl;',
      'var c = h - 6.0;',
      'var r = max(2.0, sp * 0.8);',
    ];
    if (!need.every((s) => surface.includes(s))) return false;
    if (
      /\bwaveCeil\(/.test(surface) &&
      count(surface, /\bwaveCeil\(/g) > 1 &&
      !(
        surface.includes('clr = clamp(hs - waveCeil(p, hs, L, sp), -3.0, 3.0);') &&
        surface.includes('if (sp < 64.0) {') &&
        surface.includes('let L = frame.keyDir.xyz;')
      )
    )
      return false;
    if (count(emit, /\bwaveCeil\(/g) > 1 && !emit.includes('waveCeil(e, cA(e).y, frame.keyDir.xyz, 2.0) + 0.6'))
      return false;
  }
  if (
    count(surface, /\bcrestPath\(/g) > 1 &&
    ![
      'let el = max(L.y, 0.05) / max(length(L.xz), 1e-3) + 0.06;',
      '1.0 - smoothstep(4.0, 22.0, wid)',
      'if (sp < 64.0) {',
    ].every((s) => surface.includes(s))
  )
    return false;
  if (count(emit, /\bcrestPath\(/g) > 1) return false;
  for (const src of [surface, emit]) {
    for (const m of src.matchAll(/\b(?:cA|cB|cC|cD|sA|sB|fH|ground)\(/g)) {
      let k = m.index + m[0].length,
        d = 1;
      const k0 = k;
      for (; k < src.length && d; k++) {
        if (src[k] === '(') d++;
        else if (src[k] === ')') d--;
      }
      for (const n of src.slice(k0, k).matchAll(/(?<![\w.])(\d+(?:\.\d+)?)/g)) if (+n[1] > 40) return false;
    }
    if (count(src, /\bwaveCeil\(/g) > 2 || count(src, /\bcrestPath\(/g) > 2) return false;
    if (count(src, /\b[AB]_\b/g) > 10 || /\bocean(Displace|Deriv|Height|Normal|Foam|Velocity)At\(/.test(src))
      return false;
  }
  return true;
}

export function plainField(code, waves) {
  const m = code.match(/@group\(0\) @binding\(7\) var<uniform> WV: array<vec4f, (\d+)>;/);
  if (!m || +m[1] * 4 !== waves.length) return null;
  return {
    code,
    size: waves.length * 4,
    name: 'WV',
    table: (wv, t, out) => {
      out.set(wv);
      return out;
    },
  };
}

export function cullField(ff, levels, clip, { margin = 72, home = 240, shore = 80, range = 26, poison = false } = {}) {
  if (
    !ff ||
    !ff.code.includes(ANCHOR) ||
    !ff.code.includes('@workgroup_size(8, 8)') ||
    !ff.code.includes('fn shoreAt(') ||
    !ff.code.includes('let half_ = LV[l];') ||
    !['oA', 'oB', 'oC', 'oD'].every((o) => ff.code.includes(`textureStore(${o}, g.xy, l,`))
  )
    return null;
  const N4 = ff.size / 16,
    KEEP = 6,
    X = 6 + KEEP;
  const nm = ff.name || 'FT',
    decl = `var<uniform> ${nm}: array<vec4f, ${N4}>;`;
  if (!ff.code.includes(decl)) return null;
  let rmax = 64 * 0.8;
  for (let i = 0; i < 9; i++) rmax = rmax * 1.38 + 1;
  const F = (i) => `${nm}[${N4 + i}]`;
  const drop = poison
    ? 'textureStore(oA, g.xy, l, vec4f(30.0, 60.0, 30.0, 1.0)); textureStore(oB, g.xy, l, vec4f(3.0, -3.0, 0.0, 40.0)); textureStore(oC, g.xy, l, vec4f(20.0, 20.0, 20.0, 1.0)); textureStore(oD, g.xy, l, vec4f(1.0)); return;'
    : 'textureStore(oA, g.xy, l, vec4f(0.0)); textureStore(oB, g.xy, l, vec4f(0.0, 0.0, 1.0, 0.0)); textureStore(oC, g.xy, l, vec4f(0.0)); textureStore(oD, g.xy, l, vec4f(0.0)); return;';
  const test = `  if (${F(5)}.w > 0.5) {
    let tc = cu.c.xy + ((vec2f(g.xy & vec2u(0xfffffff8u)) + 4.0) / ${clip}.0 * 2.0 - 1.0) * half_;
    let tr = sp * 5.7;
    var open_ = max(abs(tc.x), abs(tc.y)) > ${f1(home)} + sp * 4.0;
    for (var k = 0; k < min(i32(${F(4)}.w), ${KEEP}); k++) { let q = ${nm}[${N4 + 6} + k]; if (length(tc - q.xy) < q.z + tr) { open_ = false; } }
    if (open_) {
      if (tr < 100.0) { open_ = shoreAt(tc).x > ${f1(shore)} + tr; }
      else { for (var k = 0; k < 9; k++) { let o = (vec2f(f32(k % 3), f32(k / 3)) - 1.0) * sp * 3.0; if (shoreAt(tc + o).x < ${f1(shore)} + sp * 2.2) { open_ = false; } } }
    }
    if (open_) {
      let dc = length(tc - ${F(5)}.xy);
      let rad = tr + ${F(5)}.z + dc * 0.05;
      let sw = ${F(4)}.xy * min(${F(4)}.z, 18.2 * max(2.0, 2.4 * max((dc + ${F(4)}.z) / 28.0, 0.5)) + 46.0);
      let a0 = vec3f(tc.x, 0.0, tc.y); let a1 = vec3f(tc.x - sw.x, 0.0, tc.y - sw.y);
      let drop_ = dc * dc * 1.2 / 1.2742e7;
      var out_ = false;
      ${[0, 1, 2, 3].map((i) => `{ let pl = ${F(i)}; let up = select(-(${f1(range)} + drop_), ${f1(range + 20)}, pl.y > 0.0) * pl.y; if (max(dot(pl.xyz, a0), dot(pl.xyz, a1)) + up + pl.w < -rad) { out_ = true; } }`).join('\n      ')}
      if (out_) { ${drop} }
    }
  }
`;
  const code = ff.code
    .replace(decl, () => `var<uniform> ${nm}: array<vec4f, ${N4 + X}>;`)
    .replace(ANCHOR, () => test + ANCHOR);
  return {
    ...ff,
    code,
    size: (N4 + X) * 16,
    viewAt: N4 * 4,
    setView(out, m, L, cam, scale = 1, keep = null) {
      const o = N4 * 4;
      out[o + 23] = 0;
      if (!m || !L || !cam) return out;
      for (let k = 0; k < 4; k++) {
        const r = k >> 1,
          s = k & 1 ? -1 : 1;
        const a = m[3] + s * m[r],
          b = m[7] + s * m[4 + r],
          c = m[11] + s * m[8 + r],
          d = m[15] + s * m[12 + r];
        const l = Math.hypot(a, b, c);
        if (!(l > 1e-6) || !Number.isFinite(d)) return out;
        out[o + k * 4] = a / l;
        out[o + k * 4 + 1] = b / l;
        out[o + k * 4 + 2] = c / l;
        out[o + k * 4 + 3] = d / l;
      }
      const hl = Math.max(Math.hypot(L[0], L[2]), 1e-3);
      const slope = Math.max(L[1], 0.02) / hl;
      const reach = Math.min(rmax, ((range + 4) * scale) / slope);
      if (!Number.isFinite(reach)) return out;
      const nk = keep ? keep.length : 0;
      if (nk > KEEP) return out;
      for (let k = 0; k < nk; k++) {
        out[o + 24 + k * 4] = keep[k][0];
        out[o + 25 + k * 4] = keep[k][1];
        out[o + 26 + k * 4] = keep[k][2];
      }
      out[o + 16] = L[0] / hl;
      out[o + 17] = L[2] / hl;
      out[o + 18] = reach;
      out[o + 19] = nk;
      out[o + 20] = cam[0];
      out[o + 21] = cam[2];
      out[o + 22] = margin * scale;
      out[o + 23] = 1;
      return out;
    },
  };
}

export function fieldScale(code, options = {}) {
  const hsd = +(code.match(/const HSD = ([\d.]+);/) || [])[1];
  const base = Math.max(1, (hsd > 0 ? hsd : 7.8) / 3.9) * Math.max(1, Math.min(2, +options.waveScale || 1));
  return (look = {}) => {
    const k = base * Math.max(1, Math.min(4, +look.crestK || 1), Math.min(4, (+look.surge || 0) / 0.7));
    return Number.isFinite(k) ? k : 4;
  };
}

export function setFieldView(ff, tab, engine, fr, scale) {
  const v = engine.frame?.views;
  let keep = null;
  const add = (L) => {
    if (Array.isArray(L)) for (const q of L) if (q && q.length >= 3) (keep ||= []).push(q);
  };
  add(engine.services?.sea?.seaKeep);
  for (const m of engine.modules || []) if (m.seaKeep) add(m.seaKeep);
  return ff.setView(tab, v?.viewProjNJ, v?.keyDir, fr.cam?.position, scale, keep);
}

export function fieldCull({ CLIP_CODE, LEVELS, CLIP, stageWaves, emit = '' }) {
  return {
    name: 'fieldcull',
    attach(S) {
      const { sea, dev, engine, ctx } = S;
      if (!S.src || !fieldReadersKnown(S.src, emit) || !sea.sites || sea.fastField) return null;
      const hostBG = sea.clipBG,
        bgd = S.descOf(hostBG);
      if (!bgd || !bgd.entries.some((e) => e.binding === 7)) return null;
      const waves = stageWaves(sea.sites),
        ff = cullField(plainField(CLIP_CODE, waves), LEVELS, CLIP);
      if (!ff) return null;
      const buf = S.own(dev.createBuffer({ size: ff.size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      const bg = S.regroup(hostBG, { 7: buf });
      const tab = ff.table(waves, 0, new Float32Array(ff.size / 4)),
        scale = fieldScale(CLIP_CODE, ctx.options);
      dev.queue.writeBuffer(buf, 0, tab);
      let pipe = null,
        keep = null,
        hostP = null;
      holdLoad(
        sea,
        S.ready
          .then(() => {
            hostP = sea.clipP;
            const d = S.descOf(hostP);
            if (!d?.compute || !d.layout || d.layout === 'auto') return;
            const given = d.compute.module?.__src;
            if (given !== undefined && given !== CLIP_CODE) return;
            return dev
              .createComputePipelineAsync({
                ...d,
                label: 'parcelFieldCulled',
                compute: {
                  ...d.compute,
                  module: dev.createShaderModule({ label: 'parcelFieldCulled', code: ff.code }),
                },
              })
              .then((p) => {
                pipe = p;
              });
          })
          .catch(() => {}),
      );
      return {
        get active() {
          return !!pipe;
        },
        before(fr) {
          if (!pipe || sea.fastField || sea.clipP !== hostP || sea.clipBG !== hostBG) return;
          setFieldView(ff, tab, engine, fr, scale(sea.look));
          dev.queue.writeBuffer(buf, ff.viewAt * 4, tab, ff.viewAt, tab.length - ff.viewAt);
          keep = true;
          sea.clipP = pipe;
          sea.clipBG = bg;
        },
        after() {
          if (keep) {
            sea.clipP = hostP;
            sea.clipBG = hostBG;
            keep = false;
          }
        },
      };
    },
  };
}
