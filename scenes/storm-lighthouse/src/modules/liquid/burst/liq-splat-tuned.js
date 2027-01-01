import { scratchBuffer } from '../../../engine/scratch.js';

const SMALL = 48;
const MID = 256;
const LANES = 16;
const MIDCAP = 98304;

const FIXS = 'const BFIX: f32 = 524288.0; const AFIX: f32 = 1048576.0;\n';
const F1 = 'r16float',
  F2 = 'rg16float',
  F4 = 'rgba16float';
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };

const need = (c, what) => {
  if (!c) throw new Error('burst shader changed: ' + what);
  return c;
};
const swap = (s, a, b, what) => {
  const r = s.replace(a, b);
  need(r !== s, what || String(a));
  return r;
};
const clean = (s) => s.replace(/\/\/[^\n]*/g, '');

function body(s, head) {
  const m = need(s.match(head), String(head));
  let k = s.indexOf('{', m.index + m[0].length - 1),
    d = 0;
  const i = k;
  for (; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) break;
  }
  return { m, start: m.index, open: i, end: k + 1, text: s.slice(i + 1, k) };
}
const VS =
  /@vertex\s+fn\s+vs\s*\(\s*@builtin\(vertex_index\)\s*(\w+)\s*:\s*u32\s*,\s*@builtin\(instance_index\)\s*(\w+)\s*:\s*u32\s*\)\s*->\s*(\w+)\s*\{/;
const FS = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)\s*\{/;

function members(s, name) {
  const b = body(s, new RegExp(`struct\\s+${name}\\s*\\{`));
  return b.text
    .split(/,(?![^<(]*[>)])/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = need(x.match(/^(.*?)\b(\w+)\s*:\s*(.+)$/s), 'struct ' + name);
      return {
        name: m[2],
        type: m[3].trim().replace(/\s/g, '').replace(/<f32>/g, 'f'),
        pos: /@builtin\(position\)/.test(m[1]),
        flat: /flat/.test(m[1]),
      };
    });
}

const ARG0 = [4, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0];
const NB = '(u.n.y + u.n.z)';

const KNOWN =
  'let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; } let ip = vec2i(i.pos.xy); let d = linearDepth(textureLoad(sceneDepthCopy, ip, 0)); let vis = saturate((d - i.q.z + 0.3) / (0.5 + i.q.w * 1.5)); if (vis <= 0.0) { discard; } var f = (1.0 - r2) * (1.0 - r2) * 1.9; if (i.e.w > 0.5) { let nz = volNoise(vec3f(i.q.xy * 0.3 + i.e.yz, i.e.y)); f *= saturate(1.0 + ((nz.r - 0.5) * 2.2 + (nz.g - 0.5) * 1.2) * K_erode() * (0.5 + r2)); } let w = f * i.c.w * vis; let fr = textureLoad(front, ip / 2, 0).x; let behind = select(0.0, max(i.q.z - (u.vw.x - fr), 0.0), fr > 0.0); let k = exp(-behind / K_depthK()) + 0.01; return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, w * k * behind, 0.0), vec4f(i.c.rgb * w, w));';

function foldOf(t) {
  if (t === KNOWN) return { known: true, dk: 'K_depthK()' };
  const A =
    'let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; } let ip = vec2i(i.pos.xy); let d = linearDepth(textureLoad(sceneDepthCopy, ip, 0)); let vis = saturate((d - i.q.z + 0.3) / (0.5 + i.q.w * 1.5)); if (vis <= 0.0) { discard; } var f = (1.0 - r2) * (1.0 - r2) * 1.9;';
  const B =
    'let w = f * i.c.w * vis; let fr = textureLoad(front, ip / 2, 0).x; let behind = select(0.0, max(i.q.z - (u.vw.x - fr), 0.0), fr > 0.0); let k = exp(-behind / ';
  const C =
    ') + 0.01; return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, w * k * behind, 0.0), vec4f(i.c.rgb * w, w));';
  const j = t.indexOf(B);
  if (!t.startsWith(A) || j < 0 || !t.endsWith(C)) return null;
  const dk = t.slice(j + B.length, t.length - C.length);
  if (!/^[\w\s.()+*\/,-]+$/.test(dk) || /(?<![\w.])(i|r2|f|w|fr|behind|vis|d|ip)\b/.test(dk)) return null;
  let mid = t.slice(A.length, j).trim();
  if (
    /\b(discard|return|continue|break)\b/.test(mid) ||
    /(?<![\w.])(ip|d|vis|z|rr|er|iv|zz|cf|tf|sh|W|x|y|q|fw|fr|k|o|wk|dk|Cc|E|zr|inv|lo|hi|lane|step_|sb_m)\b/.test(
      mid.replace(/\b(let|var)\s+nz\b/g, ''),
    )
  )
    return null;
  mid = mid
    .replace(/(?<![\w.])i\.q\.xy\b/g, 'q')
    .replace(/(?<![\w.])i\.q\.x\b/g, 'q.x')
    .replace(/(?<![\w.])i\.q\.y\b/g, 'q.y')
    .replace(/(?<![\w.])i\.q\.z\b/g, 'z')
    .replace(/(?<![\w.])i\.q\.w\b/g, 'rr')
    .replace(/(?<![\w.])i\.e\b/g, 'E')
    .replace(/(?<![\w.])i\.c\b/g, 'Cc');
  if (/(?<![\w.])i\b/.test(mid)) return null;
  return { known: false, mid, dk };
}

function inlineOf(t) {
  const A = 'let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }';
  const C = 'return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, w * k * behind, 0.0), vec4f(i.c.rgb * w, w));';
  if (!t.startsWith(A) || !t.endsWith(C)) return null;
  let b = t.slice(A.length, t.length - C.length).trim();
  if (/\b(return|continue)\b/.test(b) || /sb_/.test(b)) return null;
  b = b
    .replace(/(?<![\w.])i\.q\.xy\b/g, 'sb_q')
    .replace(/(?<![\w.])i\.q\.x\b/g, 'sb_q.x')
    .replace(/(?<![\w.])i\.q\.y\b/g, 'sb_q.y')
    .replace(/(?<![\w.])i\.q\.z\b/g, 'sb_zr.x')
    .replace(/(?<![\w.])i\.q\.w\b/g, 'sb_zr.y')
    .replace(/(?<![\w.])i\.q\.zw\b/g, 'sb_zr')
    .replace(/(?<![\w.])i\.pos\.xy\b/g, 'sb_px')
    .replace(/(?<![\w.])i\.e\b/g, 'sb_E')
    .replace(/(?<![\w.])i\.c\b/g, 'sb_C')
    .replace(/\bdiscard\s*;/g, 'continue;');
  if (/(?<![\w.])i\b/.test(b)) return null;
  const vary = ['r2', 'sb_q', 'sb_px'],
    pre = [];
  let rest = '',
    k = 0;
  while (k < b.length) {
    const m = /^\s*let\s+(\w+)\s*=\s*([^;{}]*);/.exec(b.slice(k));
    if (!m) break;
    k += m[0].length;
    if (vary.some((v) => new RegExp(`(?<![\\w.])${v}\\b`).test(m[2])) || /texture/.test(m[2])) {
      vary.push(m[1]);
      rest += m[0];
    } else pre.push(m[0].trim());
  }
  return { inline: true, pre: pre.join(' '), body: rest + b.slice(k) };
}

export function build(SH, half = false) {
  const FRONT = clean(need(SH.FRONT, 'FRONT')),
    ACCUM = clean(need(SH.ACCUM, 'ACCUM')),
    MIST = clean(SH.MIST || ''),
    COMP = clean(need(SH.COMP, 'COMP'));
  for (const s of [FRONT, ACCUM])
    need(
      /@group\(2\)\s*@binding\(0\)\s*var<uniform>\s*u\s*:/.test(s) &&
        /@group\(2\)\s*@binding\(1\)\s*var<storage,\s*read>\s*N\s*:/.test(s),
      'bindings',
    );
  need(
    /@group\(2\)\s*@binding\(2\)\s*var\s+\w+\s*:\s*texture_2d<f32>\s*;/.test(ACCUM) &&
      !/@binding\(([3-9]|\d\d)\)/.test(ACCUM) &&
      !/@binding\(2\)/.test(FRONT),
    'bindings',
  );
  need(
    /struct\s+\w+\s*\{\s*\w+\s*:\s*vec4f\s*,\s*\w+\s*:\s*vec4f\s*,\s*\w+\s*:\s*vec4f\s*,\s*n\s*:\s*vec4u/.test(ACCUM) &&
      /struct\s+Nd\s*\{\s*p\s*:\s*vec4f/.test(ACCUM),
    'layout',
  );
  need(
    /let\s+(\w+)\s*=\s*u\.n\.w\s*&\s*255u\s*;\s*let\s+(\w+)\s*=\s*u\.n\.w\s*>>\s*8u\s*;\s*let\s+\w+\s*=\s*u\.n\.y\s*\*\s*\1\s*;/.test(
      ACCUM,
    ),
    'child numbering',
  );
  need(
    /fn\s+quad\s*\(\s*(\w+)\s*:\s*u32\s*\)\s*->\s*vec2f\s*\{\s*return\s+vec2f\(f32\(\1\s*&\s*1u\),\s*f32\(\1\s*>>\s*1u\)\)\s*\*\s*2\.0\s*-\s*1\.0;\s*\}/.test(
      ACCUM,
    ),
    'quad',
  );
  const tex = (b) =>
    need(COMP.match(new RegExp(`@group\\(2\\)\\s*@binding\\(${b}\\)\\s*var\\s+(\\w+)\\s*:`)), 'composite')[1];
  const tA = tex(1),
    tB = tex(2),
    tC = tex(3);
  let comp = COMP,
    narrow = true;
  const fb = new RegExp(
    `select\\(\\s*(\\w+)\\.rgb\\s*/\\s*max\\(\\s*\\1\\.w\\s*,\\s*[\\d.e-]+\\s*\\)\\s*,\\s*((\\w+)\\.rgb\\s*/\\s*max\\(\\s*\\3\\.w\\s*,\\s*[\\d.e-]+\\s*\\))\\s*,\\s*\\3\\.w\\s*>\\s*[\\d.e-]+\\s*\\)`,
  );
  const fm = comp.match(fb);
  if (fm && new RegExp(`let\\s+${fm[1]}\\s*=\\s*textureLoad\\(\\s*${tC}\\s*,`).test(comp))
    comp = comp.replace(fb, '$2').replace(new RegExp(`let\\s+${fm[1]}\\s*=\\s*textureLoad\\(\\s*${tC}\\s*,[^;]*;`), '');
  if (new RegExp(`\\b${tC}\\b`).test(comp.replace(/@group[^;]*;/g, ''))) narrow = false;
  if (narrow) {
    let rest = comp.replace(/@group[^;]*;/g, '');
    const uses = [...rest.matchAll(new RegExp(`texture(?:Load|SampleLevel)\\(\\s*${tB}\\s*,`, 'g'))];
    for (const u of uses) {
      let k = u.index + u[0].length,
        d = 1;
      for (; k < rest.length && d; k++) {
        if (rest[k] === '(') d++;
        else if (rest[k] === ')') d--;
      }
      const after = rest.slice(k),
        before = rest.slice(0, u.index);
      const sw = after.match(/^\.(\w+)/),
        nm = before.match(/(?:let|var)\s+(\w+)\s*=\s*$/);
      if (sw) {
        if (!/^[xyrg]{1,2}$/.test(sw[1])) narrow = false;
      } else if (nm) {
        const r2 = rest.slice(0, u.index - nm[0].length) + after;
        for (const q of r2.matchAll(new RegExp(`(?<![\\w.])${nm[1]}\\b(\\.\\w+)?`, 'g')))
          if (!q[1] || !/^\.[xyrg]{1,2}$/.test(q[1])) narrow = false;
      } else narrow = false;
    }
    if (
      new RegExp(`\\b${tB}\\b`).test(rest.replace(new RegExp(`texture(?:Load|SampleLevel)\\(\\s*${tB}\\s*,`, 'g'), ''))
    )
      narrow = false;
  }
  if (!narrow) comp = COMP;
  else {
    comp = comp.replace(
      new RegExp(
        `(let\\s+(\\w+)\\s*=\\s*textureLoad\\(\\s*${tA}\\s*,[^;]*;)([^]*?)(if\\s*\\(([^;{}]*)\\)\\s*\\{\\s*discard;\\s*\\})`,
      ),
      (all, a, n, mid, g) => (new RegExp(`\\b${n}\\b`).test(mid + g) || /[{}]/.test(mid) ? all : mid + g + '\n' + a),
    );
  }
  const NC = narrow ? 6 : 12;
  const remap = (s, expr) =>
    swap(s, VS, (all, vi, ii, T) => `fn sb_vs(${vi}: u32, ${ii}: u32) -> ${T} {`, 'vertex entry') +
    `\n@group(2) @binding(4) var<storage, read> SB_LIVE: array<u32>;\n@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ${s.match(VS)[3]} { return sb_vs(vi, ${expr}); }\n`;
  const fr = remap(FRONT, `SB_LIVE[${NB} + ii]`);
  const head = ACCUM.slice(0, ACCUM.search(/@group\(2\)\s*@binding\(2\)/));
  const fv = body(FRONT, VS).text;
  const ft = fv.match(/let\s+(\w+)\s*=\s*N\[\w+\];\s*if\s*\(([^;{}]*)\)\s*\{\s*return\s+\w+;\s*\}/);
  const ftest = ft
    ? `let ${ft[1]} = sb_n; if (!(${ft[2]})) { SB_LIVE[${NB} + atomicAdd(&SB_ARG[1], 1u)] = sb_i; }`
    : `SB_LIVE[${NB} + atomicAdd(&SB_ARG[1], 1u)] = sb_i;`;
  const pick =
    head +
    /* wgsl */ `
@group(2) @binding(2) var<storage, read_write> SB_ARG: array<atomic<u32>>;
@group(2) @binding(3) var<storage, read_write> SB_LIVE: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let sb_i = gid.x; if (sb_i >= ${NB}) { return; }
  let sb_n = N[sb_i]; if (sb_n.p.w <= 0.0) { return; }
  {
    if (sb_i < u.n.y) { SB_LIVE[atomicAdd(&SB_ARG[16], 1u)] = sb_i; } else { SB_LIVE[(${NB} - 1u) - atomicAdd(&SB_ARG[17], 1u)] = sb_i; }
    ${ftest}
  }
}`;
  const fin =
    head +
    /* wgsl */ `
@group(2) @binding(2) var<storage, read_write> SB_ARG: array<u32>;
@group(2) @binding(3) var<storage, read_write> SB_CNT: array<u32>;
@group(2) @binding(4) var<storage, read_write> SB_DSP: array<u32>;
@compute @workgroup_size(1) fn main() {
  SB_CNT[0] = SB_ARG[16]; SB_CNT[1] = SB_ARG[17];
  let g = (SB_ARG[16] * (u.n.w & 255u) + SB_ARG[17] * (u.n.w >> 8u) + 63u) / 64u;
  SB_DSP[0] = min(g, 65535u); SB_DSP[1] = (g + 65534u) / 65535u; SB_DSP[2] = 1u;
}
@compute @workgroup_size(1) fn midn() {
  SB_CNT[2] = min(SB_ARG[18], ${MIDCAP}u);
  let g = (SB_CNT[2] * ${LANES}u + 63u) / 64u;
  SB_DSP[0] = min(g, 65535u); SB_DSP[1] = (g + 65534u) / 65535u; SB_DSP[2] = 1u;
}`;
  const order =
    head +
    /* wgsl */ `
@group(2) @binding(2) var<storage, read_write> SB_ARG: array<u32>;
@group(2) @binding(3) var<storage, read_write> SB_BITS: array<u32>;
@group(2) @binding(4) var<storage, read_write> SB_BIG: array<u32>;
var<workgroup> sb_sum: array<u32, 256>;
var<workgroup> sb_any: u32;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  if (li == 0u) { sb_any = SB_ARG[19]; }
  if (workgroupUniformLoad(&sb_any) == 0u) { return; }
  let total = u.n.y * (u.n.w & 255u) + u.n.z * (u.n.w >> 8u);
  let words = (total + 31u) / 32u; let per = (words + 255u) / 256u;
  let w0 = min(li * per, words); let w1 = min(w0 + per, words);
  var n = 0u;
  for (var w = w0; w < w1; w++) { n += countOneBits(SB_BITS[w]); }
  sb_sum[li] = n; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var a = 0u; if (li >= d) { a = sb_sum[li - d]; }
    workgroupBarrier(); sb_sum[li] += a; workgroupBarrier();
  }
  var o = sb_sum[li] - n;
  if (n > 0u) {
    for (var w = w0; w < w1; w++) {
      var b = SB_BITS[w]; if (b == 0u) { continue; }
      SB_BITS[w] = 0u;
      while (b != 0u) { let i = firstTrailingBit(b); b &= b - 1u; SB_BIG[o] = w * 32u + i; o++; }
    }
  }
  if (li == 255u) { SB_ARG[5] = sb_sum[255]; }
}`;
  const vs = body(ACCUM, VS),
    fs = body(ACCUM, FS);
  const VT = vs.m[3],
    OT = fs.m[3],
    VI = vs.m[1],
    II = vs.m[2];
  const vm = members(ACCUM, VT),
    om = members(ACCUM, OT);
  need(om.length === 3 && om.every((x) => x.type === 'vec4f'), 'outputs');
  const P = need(
    vm.find((x) => x.pos),
    'position',
  ).name;
  const smooth = vm.filter((x) => !x.pos && !x.flat);
  need(smooth.length === 1 && /^vec[234]f$/.test(smooth[0].type), 'varyings');
  const Q = smooth[0].name;
  need(new RegExp(`\\.\\s*${Q}\\s*=\\s*(?:vec[234]f\\(\\s*)?(\\w+)\\s*[,)]`).test(vs.text), 'quad coordinate');
  const qn = vs.text.match(new RegExp(`\\.\\s*${Q}\\s*=\\s*(?:vec[234]f\\(\\s*)?(\\w+)\\s*[,)]`))[1];
  need(new RegExp(`let\\s+${qn}\\s*=\\s*quad\\(\\s*${VI}\\s*\\)\\s*;`).test(vs.text), 'quad call');
  need((vs.text.match(new RegExp(`\\b${VI}\\b`, 'g')) || []).length === 1, 'vertex index use');
  need(!/\b(dpdx|dpdy|fwidth|textureSample|textureSampleBias|textureSampleCompare)\s*\(/.test(ACCUM), 'derivatives');
  const strip = (s) => s.replace(/@builtin\(\w+\)|@location\(\d+\)|@interpolate\([^)]*\)/g, '');
  let vt = vs.text;
  const pm = [
    ...vt.matchAll(
      new RegExp(`(\\w+)\\.${P}\\s*=\\s*frame\\.viewProj\\s*\\*\\s*vec4f\\(([^;]*),\\s*1(?:\\.0)?\\s*\\)\\s*;`, 'g'),
    ),
  ];
  const after = pm.length === 1 ? vt.slice(pm[0].index + pm[0][0].length) : '';
  const qi = vt.search(new RegExp(`let\\s+${qn}\\s*=`));
  const mid = pm.length === 1 ? vt.slice(qi, pm[0].index).replace(/^[^;]*;/, '') : 'x';
  const qre = new RegExp(`(?<![\\w.])${qn}\\b`, 'g');
  const restQ = after.replace(new RegExp(`(\\.\\s*${Q}\\s*=\\s*(?:vec[234]f\\(\\s*)?)${qn}\\b`), '$1');
  let one = pm.length === 1 && pm[0].index > qi && !mid.trim() && !qre.test(restQ);
  let corners;
  if (one) {
    const e = pm[0][2],
      at = (x, y) =>
        `{ let ${qn} = vec2f(${x}, ${y}); sb_c${x === '0.0' && y === '0.0' ? 0 : x === '1.0' ? 1 : 2} = frame.viewProj * vec4f(${e}, 1.0); }`;
    vt =
      vt.slice(0, pm[0].index) +
      at('0.0', '0.0') +
      at('1.0', '0.0') +
      at('0.0', '1.0') +
      ` sb_ok = true; ${pm[0][1]}.${P} = sb_c0;` +
      after;
    corners = `let sb_v0 = sb_vs(0u, sb_ii); if (!sb_ok) { return; }`;
  } else {
    corners = `let sb_a = sb_vs(0u, sb_ii); let sb_b = sb_vs(1u, sb_ii); let sb_d = sb_vs(2u, sb_ii);
  if (all(sb_a.${P} == sb_b.${P})) { return; }
  let sb_v0 = sb_a; sb_c1 = sb_b.${P} - sb_a.${P}; sb_c2 = sb_d.${P} - sb_a.${P};
  sb_c0 = sb_a.${P} + 0.5 * (sb_c1 + sb_c2); sb_c1 = sb_c0 + 0.5 * sb_c1; sb_c2 = sb_c0 + 0.5 * sb_c2;`;
  }
  const ftx = fs.text.replace(/\bdiscard\s*;/g, 'return sb_none();');
  let lib = ACCUM.slice(0, Math.min(vs.start, fs.start));
  const [A, B] =
    vs.start < fs.start
      ? [
          [vs, `fn sb_vs(${VI}: u32, ${II}: u32) -> ${VT} {${vt}}`],
          [fs, `fn sb_fs(${fs.m[1]}: ${VT}) -> ${OT} {${ftx}}`],
        ]
      : [
          [fs, `fn sb_fs(${fs.m[1]}: ${VT}) -> ${OT} {${ftx}}`],
          [vs, `fn sb_vs(${VI}: u32, ${II}: u32) -> ${VT} {${vt}}`],
        ];
  lib = strip(lib + A[1] + ACCUM.slice(A[0].end, B[0].start) + B[1] + ACCUM.slice(B[0].end));
  const [oa, ob, oc] = om.map((x) => 'sb_o.' + x.name);
  const chans = [
    `${oa}.x`,
    `${oa}.y`,
    `${oa}.z`,
    `${oa}.w`,
    `${ob}.x`,
    `${ob}.y`,
    ...(narrow ? [] : [`${ob}.z`, `${ob}.w`, `${oc}.x`, `${oc}.y`, `${oc}.z`, `${oc}.w`]),
  ];
  const setQ = smooth[0].type === 'vec2f' ? `sb_v.${Q} = sb_q;` : `sb_v.${Q}.x = sb_q.x; sb_v.${Q}.y = sb_q.y;`;
  const shape =
    narrow &&
    fs.m[1] === 'i' &&
    Q === 'q' &&
    P === 'pos' &&
    smooth[0].type === 'vec4f' &&
    om.map((x) => x.name).join() === 'a,b,c' &&
    vm.length === 4 &&
    vm.some((x) => x.name === 'c' && x.flat && x.type === 'vec4f') &&
    vm.some((x) => x.name === 'e' && x.flat && x.type === 'vec4f');
  const txt = fs.text.split(/\s+/).join(' ').trim();
  const fold = shape ? foldOf(txt) || inlineOf(txt) : null;
  const fast = !!fold;
  need(fast && one, 'droplet shading');
  const cs =
    lib +
    '\n' +
    FIXS +
    /* wgsl */ `
@group(2) @binding(3) var<storage, read_write> SB_ACC: array<atomic<u32>>;
@group(2) @binding(4) var<storage, read> SB_LIVE: array<u32>;
@group(2) @binding(5) var<storage, read_write> SB_ARG: array<atomic<u32>>;
@group(2) @binding(6) var<storage, read_write> SB_BITS: array<atomic<u32>>;
@group(2) @binding(7) var<storage, read> SB_CNT: array<u32>;
@group(2) @binding(8) var<uniform> SB_BOX: vec4i;
@group(2) @binding(9) var<storage, read_write> SB_MID: array<vec4f>;
var<private> sb_c0: vec4f; var<private> sb_c1: vec4f; var<private> sb_c2: vec4f; var<private> sb_ok: bool;
fn sb_none() -> ${OT} { var o: ${OT}; return o; }
fn sb_scr(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * frame.resolution.xy; }
fn sb_put(o: u32, v: f32, d: f32) { let f = u32(min(v, 1e9) + d); if (f != 0u) { atomicAdd(&SB_ACC[o], f); } }
//
//
fn sb_h(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn sb_seed(m: vec2f, z: f32) -> u32 { return sb_h(bitcast<u32>(m.x) ^ sb_h(bitcast<u32>(m.y) ^ bitcast<u32>(z))); }
fn sb_dith(v: f32, seed: u32, x: i32, y: i32) -> f32 { if (v >= 16.0) { return 0.5; } return f32(sb_h(seed ^ (u32(x) * 1973u + u32(y) * 9277u)) & 65535u) / 65536.0; }
${
  fold.inline
    ? `fn sb_fill(sb_m: vec2f, sb_inv: mat2x2f, sb_lo: vec2i, sb_hi: vec2i, sb_zr: vec2f, sb_C: vec4f, sb_E: vec4f, sb_lane: i32, sb_step: i32) {
  let sb_sd = sb_seed(sb_m, sb_zr.x); let sb_cf = sb_C.rgb * AFIX; let sb_sh = sb_E.x * BFIX; let sb_W = u32(frame.resolution.x);
  ${fold.pre}
  for (var sb_y = sb_lo.y + sb_lane; sb_y <= sb_hi.y; sb_y += sb_step) {
    for (var sb_x = sb_lo.x; sb_x <= sb_hi.x; sb_x++) {
      let sb_px = vec2f(f32(sb_x), f32(sb_y)) + 0.5;
      let sb_q = sb_inv * (sb_px - sb_m);
      let r2 = dot(sb_q, sb_q); if (r2 >= 1.0) { continue; }
      ${fold.body}
      let sb_d = sb_dith(w * BFIX, sb_sd, sb_x, sb_y);
      let sb_fw = u32(min(w * BFIX, 1e9) + sb_d);
      if (sb_fw == 0u) { continue; }
      let sb_o = (u32(sb_x) + u32(sb_y) * sb_W) * 6u; let sb_wk = w * k;
      let sb_e = sb_dith(sb_wk * AFIX, sb_sd ^ 40503u, sb_x, sb_y);
      sb_put(sb_o, sb_cf.x * sb_wk, sb_e); sb_put(sb_o + 1u, sb_cf.y * sb_wk, sb_e); sb_put(sb_o + 2u, sb_cf.z * sb_wk, sb_e); sb_put(sb_o + 3u, sb_wk * AFIX, sb_e);
      atomicAdd(&SB_ACC[sb_o + 4u], sb_fw); sb_put(sb_o + 5u, w * sb_sh, sb_d);
    }
  }
}
`
    : `fn sb_fill(sb_m: vec2f, inv: mat2x2f, lo: vec2i, hi: vec2i, zr: vec2f, Cc: vec4f, E: vec4f, lane: i32, step_: i32) {
  let z = zr.x; let rr = zr.y; let er = E.w > 0.5; let dk = ${fold.dk};
  let iv = 1.0 / (0.5 + rr * 1.5); let zz = z - 0.3;
  let sb_sd = sb_seed(sb_m, z); let cf = Cc.rgb * AFIX; let tf = Cc.w * 1.9; let sh = E.x * BFIX;
  let W = u32(frame.resolution.x);
  for (var y = lo.y + lane; y <= hi.y; y += step_) {
    for (var x = lo.x; x <= hi.x; x++) {
      let q = inv * (vec2f(f32(x), f32(y)) + 0.5 - sb_m);
      let r2 = dot(q, q); if (r2 >= 1.0) { continue; }
      let vis = saturate((linearDepth(textureLoad(sceneDepthCopy, vec2i(x, y), 0)) - zz) * iv);
      if (vis <= 0.0) { continue; }
      ${
        fold.known
          ? `var f = (1.0 - r2) * (1.0 - r2) * tf * vis;
      if (er) { let nz = volNoise(vec3f(q * 0.3 + E.yz, E.y)); f *= saturate(1.0 + ((nz.r - 0.5) * 2.2 + (nz.g - 0.5) * 1.2) * K_erode() * (0.5 + r2)); }`
          : `var f = (1.0 - r2) * (1.0 - r2) * 1.9;
      ${fold.mid}
      f *= Cc.w * vis;`
      }
      let sb_d = sb_dith(f * BFIX, sb_sd, x, y);
      let fw = u32(min(f * BFIX, 1e9) + sb_d);
      if (fw == 0u) { continue; }
      let fr = textureLoad(front, vec2i(x, y) / 2, 0).x;
      let k = select(1.0, exp(-max(z - (u.vw.x - fr), 0.0) / dk), fr > 0.0) + 0.01;
      let o = (u32(x) + u32(y) * W) * 6u; let wk = f * k;
      let sb_e = sb_dith(wk * AFIX, sb_sd ^ 40503u, x, y);
      sb_put(o, cf.x * wk, sb_e); sb_put(o + 1u, cf.y * wk, sb_e); sb_put(o + 2u, cf.z * wk, sb_e); sb_put(o + 3u, wk * AFIX, sb_e);
      atomicAdd(&SB_ACC[o + 4u], fw); sb_put(o + 5u, f * sh, sb_d);
    }
  }
}
`
}@compute @workgroup_size(64) fn mid(@builtin(global_invocation_id) gid: vec3u) {
  let id = (gid.x + gid.y * 65535u * 64u) / ${LANES}u; if (id >= SB_CNT[2]) { return; }
  let k = id * 5u; let a = SB_MID[k]; let b = SB_MID[k + 1u]; let c = SB_MID[k + 2u];
  sb_fill(a.xy, mat2x2f(a.zw, b.xy), vec2i(b.zw), vec2i(c.xy), c.zw, SB_MID[k + 3u], SB_MID[k + 4u], i32(gid.x % ${LANES}u), ${LANES});
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let sb_ch = u.n.w & 255u; let sb_sc = u.n.w >> 8u;
  let sb_nb = SB_CNT[0] * sb_ch; let sb_k = gid.x + gid.y * 65535u * 64u;
  if (sb_k >= sb_nb + SB_CNT[1] * sb_sc) { return; }
  var sb_ii: u32;
  if (sb_k < sb_nb) { sb_ii = SB_LIVE[sb_k / sb_ch] * sb_ch + sb_k % sb_ch; }
  else { let r = sb_k - sb_nb; sb_ii = u.n.y * sb_ch + (SB_LIVE[(${NB} - 1u) - r / sb_sc] - u.n.y) * sb_sc + r % sb_sc; }
  ${corners}
  let sb_m = sb_scr(sb_c0); let e1 = sb_scr(sb_c1) - sb_m; let e2 = sb_scr(sb_c2) - sb_m;
  let bb = sqrt(e1 * e1 + e2 * e2);
  let lo = max(vec2i(ceil(sb_m - bb - 0.5)), SB_BOX.xy); let hi = min(vec2i(floor(sb_m + bb - 0.5)), SB_BOX.zw);
  let sz = hi - lo + 1;
  if (min(sb_c1.w, sb_c2.w) < 0.5 || sz.x * sz.y > ${MID}) { atomicOr(&SB_BITS[sb_ii >> 5u], 1u << (sb_ii & 31u)); atomicAdd(&SB_ARG[19], 1u); return; }
  if (any(hi < lo)) { return; }
  let det = e1.x * e2.y - e1.y * e2.x; if (abs(det) < 1e-6) { return; }
  let inv = mat2x2f(vec2f(e2.y, -e1.y), vec2f(-e2.x, e1.x)) * (1.0 / det);
  if (sz.x * sz.y > ${SMALL}) {
    let id = atomicAdd(&SB_ARG[18], 1u);
    if (id < ${MIDCAP}u) {
      let k = id * 5u;
      SB_MID[k] = vec4f(sb_m, inv[0]); SB_MID[k + 1u] = vec4f(inv[1], vec2f(lo)); SB_MID[k + 2u] = vec4f(vec2f(hi), sb_v0.q.zw);
      SB_MID[k + 3u] = sb_v0.c; SB_MID[k + 4u] = sb_v0.e; return;
    }
  }
  sb_fill(sb_m, inv, lo, hi, sb_v0.q.zw, sb_v0.c, sb_v0.e, 0, 1);
}`;
  let big =
    swap(ACCUM, VS, (all, vi, ii, T) => `fn sb_vs(${vi}: u32, ${ii}: u32) -> ${T} {`) +
    `\n@group(2) @binding(3) var<storage, read> SB_BIG: array<u32>;\n@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ${VT} { return sb_vs(vi, SB_BIG[ii]); }\n`;
  if (narrow) {
    big =
      swap(big, FS, (all, i, T, O) => `fn sb_fs(${i}: ${T}) -> ${O} {`) +
      `\nstruct SB_O { @location(0) a: vec4f, @location(1) b: vec4f };\n@fragment fn fs(i: ${VT}) -> SB_O { let o = sb_fs(i); return SB_O(o.${om[0].name}, o.${om[1].name}); }\n`;
  }
  const rd = (i) => `f32(SB_ACC[o + ${i}u])`;
  const res =
    FIXS +
    /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> SB_ACC: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
struct O { @location(0) a: vec4f, @location(1) b: vec4f${narrow ? '' : ', @location(2) c: vec4f'} };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let o = (u32(fc.x) + u32(fc.y) * u32(frame.resolution.x)) * ${NC}u;
  ${narrow ? `if (SB_ACC[o + 4u] == 0u) { discard; }` : `var any_ = 0u; for (var k = 0u; k < ${NC}u; k++) { any_ |= SB_ACC[o + k]; } if (any_ == 0u) { discard; }`}
  let a = vec4f(${rd(0)}, ${rd(1)}, ${rd(2)}, ${rd(3)}) / AFIX;
  let b = vec4f(${rd(4)}, ${rd(5)}, ${narrow ? '0.0, 0.0' : rd(6) + ', ' + rd(7)}) / BFIX;
  ${narrow ? '' : `let c = vec4f(${rd(8)}, ${rd(9)}, ${rd(10)}, ${rd(11)}) / BFIX;`}
  for (var k = 0u; k < ${NC}u; k++) { SB_ACC[o + k] = 0u; }
  return O(a, b${narrow ? '' : ', c'});
}`;
  const one1 =
    [FRONT, clean(SH.BLUR?.(1, 0) || '')].every(
      (s) =>
        /return\s+vec4f\([^;]*,\s*0(?:\.0)?\s*,\s*0(?:\.0)?\s*,\s*0(?:\.0)?\s*\)\s*;/.test(s) &&
        (s.match(/return\s+vec4f/g) || []).every(() => true),
    ) &&
    [...(ACCUM + MIST + COMP).matchAll(/texture(?:Load|SampleLevel)\(\s*(?:front|tF)\s*,[^;]*/g)].every((m) =>
      /\)\s*\.[xr]\b/.test(m[0]),
    ) &&
    [...MIST.matchAll(/var\s+(\w+)\s*:\s*texture_2d/g)].every((m) => m[1] === 'front');
  if (half) {
    const H = 'ceil(frame.resolution.xy * 0.5)';
    let c2 = swap(cs, '* frame.resolution.xy; }', `* ${H}; }`);
    c2 = c2
      .replace('let sb_W = u32(frame.resolution.x);', `let sb_W = u32(${H}.x);`)
      .replace('let W = u32(frame.resolution.x);', `let W = u32(${H}.x);`)
      .replace(
        'let sb_px = vec2f(f32(sb_x), f32(sb_y)) + 0.5;\n      let sb_q = sb_inv * (sb_px - sb_m);',
        'let sb_px = (vec2f(f32(sb_x), f32(sb_y)) + 0.5) * 2.0;\n      let sb_q = sb_inv * (sb_px * 0.5 - sb_m);',
      )
      .replace('textureLoad(sceneDepthCopy, vec2i(x, y), 0)', 'textureLoad(sceneDepthCopy, vec2i(x, y) * 2, 0)')
      .replace('textureLoad(front, vec2i(x, y) / 2, 0)', 'textureLoad(front, vec2i(x, y), 0)');
    const b2 = swap(
      big,
      'let o = sb_fs(i);',
      'var sb_i = i; sb_i.pos = vec4f(i.pos.xy * 2.0, i.pos.zw); let o = sb_fs(sb_i);',
    );
    const r2 = swap(res, 'u32(frame.resolution.x)', `u32(${H}.x)`);
    need(/let uv = fc\.xy \* frame\.resolution\.zw;/.test(comp) && /sampClamp/.test(comp), 'composite');
    let k2 = comp.replace(
      new RegExp(`textureLoad\\(\\s*(${tA}|${tB})\\s*,\\s*ip\\s*,\\s*0\\s*\\)`, 'g'),
      'textureSampleLevel($1, sampClamp, uv, 0.0)',
    );
    need(!new RegExp(`textureLoad\\(\\s*(${tA}|${tB})\\b`).test(k2), 'composite reads');
    return { pick, fin, order, fr, cs: c2, big: b2, res: r2, comp: k2, narrow, NC, one1, fast };
  }
  return { pick, fin, order, fr, cs, big, res, comp, narrow, NC, one1, fast };
}

const OTHER = [
  'setViewport',
  'drawIndexed',
  'drawIndirect',
  'drawIndexedIndirect',
  'dispatchWorkgroupsIndirect',
  'setVertexBuffer',
  'setIndexBuffer',
  'setBlendConstant',
  'setStencilReference',
  'executeBundles',
  'pushDebugGroup',
  'popDebugGroup',
  'insertDebugMarker',
  'writeTimestamp',
];
const DIRECT = [
  'beginRenderPass',
  'beginComputePass',
  'copyBufferToBuffer',
  'copyBufferToTexture',
  'copyTextureToBuffer',
  'copyTextureToTexture',
  'clearBuffer',
  'resolveQuerySet',
];
function recorder() {
  const list = [],
    pool = [];
  const make = () => {
    const r = { cmds: [] };
    const P = (r.P = {
      setPipeline(p) {
        if (r.pipe) r.odd = true;
        r.pipe = p;
        r.cmds.push('setPipeline', [p]);
      },
      setBindGroup(i, g, ...a) {
        if (r.grp || a.length) r.odd = true;
        r.grp = [i, g];
        r.cmds.push('setBindGroup', [i, g, ...a]);
      },
      setScissorRect(x, y, w, h) {
        r.sc = [x, y, w, h];
        r.cmds.push('setScissorRect', r.sc);
      },
      draw(n, i = 1, f = 0, fi = 0) {
        if (r.draw || f || fi) r.odd = true;
        r.draw = [n, i, f, fi];
        r.cmds.push('draw', r.draw);
      },
      dispatchWorkgroups(x, y = 1, z = 1) {
        if (r.draw) r.odd = true;
        r.draw = [x, y, z];
        r.cmds.push('dispatchWorkgroups', r.draw);
      },
      end() {
        r.cmds.push('end', []);
      },
    });
    for (const k of OTHER)
      P[k] = (...a) => {
        r.odd = true;
        r.cmds.push(k, a);
      };
    return r;
  };
  return {
    list,
    mk(kind, args) {
      const r = pool[list.length] || (pool[list.length] = make());
      r.kind = kind;
      r.args = args;
      r.cmds.length = 0;
      r.sc = r.pipe = r.grp = r.draw = null;
      r.odd = false;
      r.role = '';
      list.push(r);
      return r.P;
    },
  };
}

export function guestOf(code) {
  try {
    const s = clean(code),
      f = body(s, FS),
      om = members(s, f.m[3]);
    if (om.length !== 3 || om.some((x) => x.type !== 'vec4f') || /sb_|SB_/.test(s)) return null;
    const rets = [...f.text.matchAll(/\breturn\b([^;]*);/g)];
    if (rets.length !== 1) return null;
    const t = rets[0][1].replace(/\s+/g, '');
    const m = new RegExp(
      `^${f.m[3]}\\(vec4f\\(([\\w.]+)\\*([\\w.]+)((?:\\*[\\d.]+)?)\\,\\2\\3\\),vec4f\\(.*,vec4f\\(\\1\\*\\2((?:\\*[\\d.]+)?)\\,\\2\\4\\)\\)$`,
    ).exec(t);
    if (!m || !(parseFloat(m[3].slice(1) || '1') > 0)) return null;
    return (
      swap(s, FS, (all, i, T, O) => `fn sb_fs(${i}: ${T}) -> ${O} {`) +
      `\nstruct SB_O { @location(0) a: vec4f, @location(1) b: vec4f };\n@fragment fn fs(i: ${f.m[2]}) -> SB_O { let o = sb_fs(i); return SB_O(o.${om[0].name}, o.${om[1].name}); }\n`
    );
  } catch {
    return null;
  }
}

function watch(enc, hold) {
  const W = { hit: false, enc };
  const saved = [];
  for (const k of DIRECT) {
    const f = enc[k];
    if (typeof f !== 'function') continue;
    saved.push([k, Object.hasOwn(enc, k) ? f : null]);
    enc[k] =
      k === 'clearBuffer' || k === 'copyBufferToBuffer'
        ? function (...a) {
            hold(() => f.apply(enc, a));
          }
        : function (...a) {
            W.hit = true;
            return f.apply(enc, a);
          };
  }
  W.end = () => {
    for (const [k, f] of saved) {
      if (f) enc[k] = f;
      else delete enc[k];
    }
  };
  return W;
}

const isAdd = (t) =>
  t?.blend &&
  ['color', 'alpha'].every(
    (k) =>
      t.blend[k]?.srcFactor === 'one' && t.blend[k]?.dstFactor === 'one' && (t.blend[k].operation || 'add') === 'add',
  );

export async function setup(m, ctx, made, groups, spare, half = false) {
  const kit = m.kit,
    dev = kit.dev,
    M = m.m,
    B = GPUBufferUsage;
  const C = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  for (const k of ['pf', 'pa', 'bx', 'by', 'pc', 'ub', 'uu', 'nodes', 'm']) need(m[k], k);
  const D = (k) => need(made.get(m[k]), k);
  const A = D('pa');
  need(
    A.targets?.length === 3 &&
      [...A.targets].every((t) => isAdd(t) && t.format === F4) &&
      A.opts?.topology === 'triangle-strip' &&
      !A.opts.depthStencil &&
      !A.opts.world,
    'pipelines',
  );
  need(
    D('pf').opts?.topology === 'triangle-strip' &&
      D('pf').targets?.length === 1 &&
      !D('pf').opts.world &&
      !D('pf').opts.depthStencil,
    'front pipeline',
  );
  need(
    !D('pc').opts?.world && !D('pc').opts?.depthStencil && !D('pc').opts?.vs && !D('pc').opts?.fs,
    'composite pipeline',
  );
  need(m.m.nB >= 0 && m.m.nS >= 0 && m.uu?.length >= 16, 'fields');
  const S = build(
    {
      FRONT: D('pf').code,
      ACCUM: A.code,
      MIST: made.get(m.pm)?.code || '',
      COMP: D('pc').code,
      BLUR: () => D('bx').code,
    },
    half,
  );
  const mod = (code, label, scene = true) => {
    const c = '// #include common\n' + (scene ? '// #include sceneinputs\n' : '') + code;
    return dev.createShaderModule({ label, code: ctx.lib.resolve(c) });
  };
  const comp = (label, code, g, scene, entryPoint = 'main') =>
    dev.createComputePipelineAsync({
      label,
      layout: ctx.pipelineLayout(scene ? ctx.sceneInputLayout : null, g),
      compute: { module: mod(code, label, scene), entryPoint },
    });
  const rend = (label, code, g, targets, topology = 'triangle-list') => {
    const module = mod(code, label);
    return dev.createRenderPipelineAsync({
      label,
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, g),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets },
      primitive: { topology },
    });
  };
  const st = 'triangle-strip';
  const known = new Set(['pf', 'pa', 'pm', 'bx', 'by', 'pc'].map((k) => m[k]));
  const extra = [...made.keys()].some((p) => !known.has(p));
  const FB = S.one1 && !extra ? F1 : D('pf').targets[0].format;
  const T = [
    { format: F4, blend: ADD },
    { format: F2, blend: ADD },
  ];
  const guests = new Map(),
    guestJobs = [];
  if (half)
    need(
      ![...made].some(([p, d]) => !known.has(p) && d.targets?.length === 3),
      'another pass draws into the droplet targets',
    );
  if (extra)
    for (const [p, d] of made) {
      if (known.has(p) || d.targets?.length !== 3) continue;
      const o = d.opts || {},
        code =
          [...d.targets].every((t) => isAdd(t) && t.format === F4) && !o.world && !o.depthStencil && !o.vs && !o.fs
            ? guestOf(d.code)
            : null;
      need(code, 'another pass draws into the droplet targets');
      guestJobs.push(rend('lbGuest', code, d.g, T, o.topology).then((q) => guests.set(p, q)));
    }
  const L = {
    k: kit.layout(['u', 'r', 'w', 'w'], C),
    n: kit.layout(['u', 'r', 'w', 'w', 'w'], C),
    f: kit.layout(['u', 'r', 'u', 'u', 'r'], VF),
    c: kit.layout(['u', 'r', 't2', 'w', 'r', 'w', 'w', 'r', 'u', 'w'], C),
    b: kit.layout(['u', 'r', 't2', 'r'], VF),
    r: kit.layout(['w'], GPUShaderStage.FRAGMENT),
  };
  const [pk, pn, pf, po, ps, pa, pr, pc, bx, by, ps2, pn2] = await Promise.all([
    comp('lbPick', S.pick, L.k),
    comp('lbCount', S.fin, L.n),
    rend('lbFront', S.fr, L.f, [{ ...D('pf').targets[0], format: FB }], st),
    comp('lbOrder', S.order, L.n),
    comp('lbSplat', S.cs, L.c, true),
    rend('lbAcc', S.big, L.b, T, st),
    rend('lbSum', S.res, L.r, T),
    rend('lbComp', S.comp, D('pc').g, D('pc').targets, D('pc').opts?.topology),
    FB === F1 ? rend('lbBx', D('bx').code, D('bx').g, [{ format: FB }]) : m.bx,
    FB === F1 ? rend('lbBy', D('by').code, D('by').g, [{ format: FB }]) : m.by,
    comp('lbSplatMid', S.cs, L.c, true, 'mid'),
    comp('lbCountMid', S.fin, L.n, false, 'midn'),
  ]);
  await Promise.all(guestJobs);
  const arg = kit.buffer(new Uint32Array(ARG0), B.STORAGE | B.INDIRECT),
    dsp = kit.buffer(16, B.STORAGE | B.INDIRECT);
  let nMax = M.nB + M.nS,
    live = kit.buffer(2 * nMax * 4);
  const cnt = kit.buffer(16),
    box = kit.uniform(16),
    boxv = new Int32Array(4);
  let gk, gf;
  const bindLive = () => {
    gk = kit.group(L.k, [m.ub, m.nodes, arg, live]);
    gf = kit.group(L.f, [m.ub, m.nodes, m.ub, m.ub, live]);
  };
  bindLive();
  const gn = kit.group(L.n, [m.ub, m.nodes, arg, cnt, dsp]);
  const X = {
    half,
    on: true,
    kind: 'tuned',
    narrow: true,
    one: FB === F1,
    fast: true,
    mode: 'tuned',
    spare: null,
    extra,
  };
  let big = null,
    bits = null,
    go = null,
    cap = 0,
    R = null,
    asked = false;
  const [mid, freeMid] = scratchBuffer(dev, 'splatMid', MIDCAP * 80);
  const room = (n) => {
    big?.destroy();
    bits?.destroy();
    cap = n;
    big = dev.createBuffer({ size: Math.max(16, n * 4), usage: B.STORAGE });
    bits = dev.createBuffer({ size: Math.max(16, Math.ceil(n / 32) * 4), usage: B.STORAGE });
    go = kit.group(L.n, [m.ub, m.nodes, arg, bits, big]);
  };
  const bind = () => {
    R.gc = kit.group(L.c, [m.ub, m.nodes, R.v[3], R.acc, live, arg, bits, cnt, box, mid]);
    R.gb = kit.group(L.b, [m.ub, m.nodes, R.v[3], big]);
  };
  const free = () => {
    if (R) {
      R.freeAcc();
      R.own.forEach((t) => t.destroy());
      R = null;
    }
  };
  X.free = () => {
    free();
    freeMid();
    big?.destroy();
    bits?.destroy();
    X.spare?.free();
  };
  const targets = () => {
    if (R && R.src === m.v) return R;
    free();
    need(m.tex?.length >= 5 && m.v?.length >= 5, 'targets');
    const w = m.tex[0].width,
      h = m.tex[0].height,
      hw = [m.tex[3].width, m.tex[3].height];
    need(w === m.w && h === m.h && hw[0] === Math.ceil(w / 2), 'target sizes');
    const own = [],
      v = [...m.v];
    const mk = (i, size, format) => {
      const t = dev.createTexture({
        size,
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      own.push(t);
      v[i] = t.createView();
    };
    const aw = half ? hw : [w, h];
    if (half) mk(0, aw, F4);
    mk(1, aw, F2);
    mk(2, [1, 1], F4);
    if (FB === F1) {
      mk(3, hw, F1);
      mk(4, hw, F1);
    }
    const [acc, freeAcc] = scratchBuffer(dev, 'splat', aw[0] * aw[1] * 4 * S.NC);
    R = { src: m.v, w: aw[0], h: aw[1], own, v, map: new Map(), acc, freeAcc };
    R.gr = kit.group(L.r, [R.acc]);
    if (!big) room(M.nB * 10 + M.nS * 6);
    bind();
    return R;
  };
  const re = (g) => {
    let o = R.map.get(g);
    if (o) return o;
    const q = groups.get(g);
    if (!q) return null;
    let moved = false;
    const list = q[1].map((r) => {
      const i = m.v.indexOf(r);
      if (i < 0 || R.v[i] === r) return r;
      moved = true;
      return R.v[i];
    });
    o = moved ? kit.group(q[0], list) : g;
    R.map.set(g, o);
    return o;
  };
  const reads = (g, set) => {
    const q = groups.get(g);
    return q ? q[1].some((r) => set.includes(m.v.indexOf(r))) : null;
  };
  if (m.v) targets();
  const same = (r, slots) =>
    r.kind === 'r' &&
    r.args[2] !== false &&
    r.args[1].length === slots.length &&
    slots.every((s, j) => r.args[1][j] === m.v[s]);
  const plain = (r) => !r.odd && r.draw && r.grp && r.grp[0] === 2;
  const ROLE = [
    ['pf', 'front', [3]],
    ['bx', 'bx', [4]],
    ['by', 'by', [3]],
    ['pa', 'acc', [0, 1, 2]],
    ['pc', 'comp', null],
  ];
  const plan = (l) => {
    const ch = m.uu[15] & 255,
      sc = m.uu[15] >> 8,
      nT = m.uu[13] + m.uu[14];
    let acc = 0,
      front = 0;
    for (const r of l) {
      if (r.kind === 'e') continue;
      r.role = '';
      for (const [k, role, slots] of ROLE)
        if (r.pipe === m[k] && plain(r) && (!slots || same(r, slots))) {
          r.role = role;
          break;
        }
      if (r.role === 'acc') {
        acc++;
        if (r.draw[0] !== 4 || r.draw[1] !== m.uu[13] * ch + m.uu[14] * sc) return 'droplet count';
      }
      if (r.role === 'front') {
        front++;
        const q = groups.get(r.grp[1]);
        if (front > 1 || r.draw[0] !== 4 || r.draw[1] !== nT || (q && (q[1][0] !== m.ub || q[1][1] !== m.nodes))) {
          if (FB === F1) return 'front draw';
          r.role = '';
        }
      }
      if (r.role === 'acc') {
        const q = groups.get(r.grp[1]);
        if (q && (q[1][0] !== m.ub || q[1][1] !== m.nodes || q[1][2] !== m.v[3])) return 'droplet inputs';
      }
      if (r.role) {
        if (r.role !== 'front' && r.role !== 'acc' && !re(r.grp[1])) return 'unknown group';
        continue;
      }
      if (guests.has(r.pipe)) {
        if (
          !acc ||
          !plain(r) ||
          r.kind !== 'r' ||
          r.args[2] !== false ||
          r.args[1].length !== 3 ||
          [0, 1, 2].some((j) => r.args[1][j] !== m.v[j]) ||
          reads(r.grp[1], [0, 1, 2]) !== false
        )
          return 'another pass draws into the droplet targets';
        r.role = 'guest';
        continue;
      }
      if (
        r.kind === 'r' &&
        [...r.args[1]].some((v) => {
          const i = m.v.indexOf(v);
          return i >= 0 && (i <= 2 || R.v[i] !== v);
        })
      )
        return 'another pass draws into the droplet targets';
      for (let i = 0; i < r.cmds.length; i += 2)
        if (r.cmds[i] === 'setBindGroup') {
          const g = r.cmds[i + 1][1],
            hit = reads(g, [1, 2]);
          if (hit === null) return 'another pass with unknown inputs';
          if (hit) return 'another pass reads the droplet targets';
        }
    }
    return acc === 1 ? '' : acc ? 'droplets drawn twice' : 'none';
  };
  const R_ = recorder(),
    rc = (...a) => R_.mk('c', a),
    rr = (...a) => R_.mk('r', a);
  const emit = (r, cp, rp) => {
    if (r.kind === 'e') {
      r.fn();
      return;
    }
    const p = (r.kind === 'c' ? cp : rp)(...r.args);
    for (let i = 0; i < r.cmds.length; i += 2) p[r.cmds[i]](...r.cmds[i + 1]);
  };
  const pass1 = (p, r, i) => {
    const k = r.cmds[i],
      a = r.cmds[i + 1];
    if (k === 'setBindGroup' && FB === F1) p.setBindGroup(a[0], re(a[1]), ...a.slice(2));
    else p[k](...a);
  };
  const ask = () => {
    if (asked || !spare) return;
    asked = true;
    spare().then(
      (s) => {
        X.spare = s;
      },
      () => {},
    );
  };
  X.draw = (orig, enc, fr_, engine, rest) => {
    if (X.direct && X.spare) {
      X.mode = 'general';
      return X.spare.frame(orig, enc, fr_, engine, rest);
    }
    const cp = kit.computePass,
      rp = kit.renderPass;
    R_.list.length = 0;
    kit.computePass = rc;
    kit.renderPass = rr;
    kit.__speedRec = { computePass: rc, renderPass: rr };
    const W = watch(enc, (fn) => R_.list.push({ kind: 'e', fn, cmds: [], role: 'cmd' }));
    let out;
    try {
      out = orig.call(m, enc, fr_, engine, ...rest);
    } finally {
      W.end();
      kit.computePass = cp;
      kit.renderPass = rp;
      kit.__speedRec = null;
    }
    const l = R_.list;
    if (!l.length) return out;
    let why = W.hit ? 'commands outside the kit passes' : '';
    if (W.hit) X.direct = true;
    if (!why) {
      try {
        targets();
        why = plan(l);
      } catch (e) {
        why = e.message;
      }
    }
    if (why) {
      if (why !== 'none') {
        X.why = why;
        ask();
        if (X.spare && !W.hit) {
          X.mode = 'general';
          X.spare.replay(l, cp, rp);
          return out;
        }
        X.mode = 'original';
      }
      for (const r of l) emit(r, cp, rp);
      return out;
    }
    X.mode = 'tuned';
    const v = R.v,
      nT = m.uu[13] + m.uu[14],
      need_ = m.uu[13] * (m.uu[15] & 255) + m.uu[14] * (m.uu[15] >> 8);
    if (nT > nMax) {
      nMax = nT;
      live = kit.buffer(2 * nMax * 4);
      bindLive();
      bind();
    }
    if (need_ > cap) {
      room(need_);
      bind();
    }
    let ra = l.find((r) => r.role === 'acc');
    if (half && ra.sc) {
      const x = Math.floor(ra.sc[0] / 2),
        y = Math.floor(ra.sc[1] / 2);
      ra.sc = [
        x,
        y,
        Math.max(1, Math.min(R.w, Math.ceil((ra.sc[0] + ra.sc[2]) / 2)) - x),
        Math.max(1, Math.min(R.h, Math.ceil((ra.sc[1] + ra.sc[3]) / 2)) - y),
      ];
    }
    const sc = ra.sc || [0, 0, R.w, R.h];
    const bxv = [sc[0], sc[1], sc[0] + sc[2] - 1, sc[1] + sc[3] - 1];
    if (bxv.some((x, i) => x !== boxv[i])) {
      boxv.set(bxv);
      dev.queue.writeBuffer(box, 0, boxv);
    }
    enc.clearBuffer(arg, 4, 4);
    enc.clearBuffer(arg, 20, 4);
    enc.clearBuffer(arg, 64, 16);
    let picked = false;
    const pick = (p) => {
      picked = true;
      p.setBindGroup(2, gk);
      p.setPipeline(pk);
      p.dispatchWorkgroups(Math.ceil(nT / 64));
      p.setBindGroup(2, gn);
      p.setPipeline(pn);
      p.dispatchWorkgroups(1);
    };
    const pass = (r, views, pipe, grp, clear = true) => {
      const q = rp(enc, views, clear);
      if (r.sc) q.setScissorRect(...r.sc);
      q.setPipeline(pipe);
      q.setBindGroup(2, grp);
      return q;
    };
    for (let j = 0; j < l.length; j++) {
      const r = l[j];
      let p;
      if (!picked && (r.role === 'front' || r.role === 'acc')) {
        p = cp(enc);
        pick(p);
        p.end();
      }
      switch (r.role) {
        case 'front':
          p = pass(r, [v[3]], pf, gf);
          p.drawIndirect(arg, 0);
          p.end();
          break;
        case 'bx':
          p = pass(r, [v[4]], bx, re(r.grp[1]));
          p.draw(...r.draw);
          p.end();
          break;
        case 'by':
          p = pass(r, [v[3]], by, re(r.grp[1]));
          p.draw(...r.draw);
          p.end();
          break;
        case 'cmd':
          r.fn();
          break;
        case 'guest':
          p = pass(r, [v[0], v[1]], guests.get(r.pipe), r.grp[1], false);
          p.draw(...r.draw);
          p.end();
          break;
        case 'comp':
          p = pass(r, r.args[1], pc, re(r.grp[1]), r.args[2] ?? true);
          p.draw(...r.draw);
          p.end();
          break;
        case 'acc':
          p = enc.beginComputePass({ label: 'lbSplat' });
          p.setPipeline(ps);
          p.setBindGroup(0, engine.globalBG);
          p.setBindGroup(1, engine.sceneInputBG);
          p.setBindGroup(2, R.gc);
          p.dispatchWorkgroupsIndirect(dsp, 0);
          p.setPipeline(pn2);
          p.setBindGroup(2, gn);
          p.dispatchWorkgroups(1);
          p.setPipeline(po);
          p.setBindGroup(2, go);
          p.dispatchWorkgroups(1);
          p.setPipeline(ps2);
          p.setBindGroup(2, R.gc);
          p.dispatchWorkgroupsIndirect(dsp, 0);
          p.end();
          p = pass(r, [v[0], v[1]], pr, R.gr);
          p.draw(3);
          p.setPipeline(pa);
          p.setBindGroup(2, R.gb);
          p.drawIndirect(arg, 16);
          p.end();
          break;
        default:
          if (
            r.kind === 'c' &&
            !picked &&
            (l[j + 1]?.role === 'front' || l[j + 1]?.role === 'acc') &&
            r.cmds[r.cmds.length - 2] === 'end'
          ) {
            p = cp(...r.args);
            for (let i = 0; i < r.cmds.length - 2; i += 2) pass1(p, r, i);
            pick(p);
            p.end();
          } else {
            p = (r.kind === 'c' ? cp : rp)(...r.args);
            for (let i = 0; i < r.cmds.length; i += 2) pass1(p, r, i);
          }
      }
    }
    return out;
  };
  return X;
}
