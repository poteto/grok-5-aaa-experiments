//
import { LOD, COLORS, GREY, warn } from './lod_shared.js';

const FN = /\bfn\s+(lod_data|lod_level|lod_blend)\s*\(\s*\)\s*->\s*([A-Za-z0-9_<>, ]+?)\s*\{/g;
const CALLS = /\blod_(data|level|blend)\s*\(/;
const TYPE = { lod_data: 'vec4f', lod_level: 'f32', lod_blend: 'f32' };
const LIVE = { lod_data: 'lodc_d', lod_level: 'lodc_lb.x', lod_blend: 'lodc_lb.y' };

function endOf(s, open) {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 123) d++;
    else if (c === 125 && !--d) return i + 1;
  }
  return -1;
}

/*                                                                                                   */
function swap(code, body) {
  const seen = new Set();
  let out = '',
    at = 0,
    m;
  const re = new RegExp(FN.source, 'g');
  while ((m = re.exec(code))) {
    const end = endOf(code, m.index + m[0].length - 1);
    if (end < 0) break;
    const line = code.lastIndexOf('\n', m.index) + 1;
    if (code.slice(line, m.index).includes('//')) continue;
    const old = code.slice(m.index, end);
    out += code.slice(at, m.index) + body(m[1], m[2].trim(), seen.has(m[1]), old);
    seen.add(m[1]);
    at = end;
    re.lastIndex = end;
  }
  return { code: out + code.slice(at), seen };
}
const blank = (s) => s.replace(/[^\n]/g, '');

/*                                                  */
export function dedupe(code) {
  if (typeof code !== 'string' || !code.includes('lod_')) return code;
  const r = swap(code, (n, t, dup, old) => (dup ? blank(old) : old));
  return r.code;
}

//
try {
  const P = globalThis.GPUDevice?.prototype;
  if (P && !P.__lodDedupe) {
    const make = P.createShaderModule;
    P.__lodDedupe = true;
    P.createShaderModule = function (d) {
      if (d && typeof d.code === 'string' && d.code.includes('lod_') && d.code.includes('fn')) {
        const c = dedupe(d.code);
        if (c !== d.code) d = { ...d, code: c };
      }
      return make.call(this, d);
    };
  }
} catch {}

export const need = { data: false, level: false, blend: false, debug: false, on: false };

/*                                                                                                                           */
function wanted(code) {
  const w = { data: false, level: false, blend: false };
  const SK =
    /(\w+)\.level = lod_level\(\); \1\.blend = lod_blend\(\); \1\.ldata = lod_data\(\); \1\.dense = \1\.level >= 0\.0 \|\|[^;]*;/g;
  let rest = code;
  if (SK.test(code)) {
    rest = code.replace(SK, '');
    const reads = (f) => new RegExp(`\\.${f}\\b(?!\\s*=[^=])`).test(rest);
    w.data = reads('ldata');
    w.blend = reads('blend');
    w.level = w.blend || reads('level') || reads('dense');
  }
  if (/\blod_data\s*\(/.test(rest)) w.data = true;
  if (/\blod_blend\s*\(/.test(rest)) w.blend = w.level = true;
  if (/\blod_level\s*\(/.test(rest)) w.level = true;
  return w;
}

const v3 = (c) => `vec3f(${c.map((x) => x.toFixed(3)).join(', ')})`;

const TABLE = `
var<private> lodc_d: vec4f = vec4f(0.0);
var<private> lodc_lb: vec2f = vec2f(-1.0, 0.0);
fn lodc_load(t: u32, pad: u32, flags: u32) {
  let h = u32(mr_off.w);
  if (h == 0u) { return; }
  let H = mr_frm[h];
  if (pad != 0u && (flags & 512u) == 0u && pad <= H.w) { lodc_d = bitcast<vec4f>(mr_frm[H.z + pad - 1u]); }
  if (H.x == 0u) { return; }
  var lo = 0u; var hi = H.x;
  for (var k = 0u; k < 24u; k++) {
    if (lo >= hi) { break; }
    let mid = (lo + hi) / 2u;
    if (mr_frm[H.y + mid].y <= t) { lo = mid + 1u; } else { hi = mid; }
  }
  if (lo < H.x) { let r = mr_frm[H.y + lo]; if (r.x <= t) { lodc_lb = vec2f(bitcast<f32>(r.z), bitcast<f32>(r.w)); } }
}
fn lodc_color(l: f32) -> vec3f {
  if (l < -0.5) { return ${v3(GREY)}; }
  let k = i32(l + 0.5);
  ${COLORS.slice(0, -1)
    .map((c, i) => `if (k == ${i}) { return ${v3(c)}; }`)
    .join('\n  ')}
  return ${v3(COLORS[COLORS.length - 1])};
}
`;

/*                                                                  */
export function patchResolve(code) {
  if (typeof code !== 'string') return code;
  const uses = code.includes('lod_') && CALLS.test(code);
  const cfg = LOD.cfg;
  if (!cfg.on) return uses ? dedupe(code) : code;
  const debug = !!cfg.debug;
  if (!uses && !debug) return code;
  //
  const W = uses ? wanted(swap(code, () => '').code) : { data: false, level: false, blend: false };
  if (!debug && !W.data && !W.level) return dedupe(code);
  try {
    const MAIN = /@compute\s*@workgroup_size\([^)]*\)\s*fn\s+mr_resolve/;
    const AT = 'let A = mr_attr[va]; let B = mr_attr[vb]; let C = mr_attr[vc];';
    if (!MAIN.test(code) || !code.includes(AT) || !code.includes('let t = vis.y * 3u;') || !code.includes('mr_off')) {
      warn('unknown material resolve; lod inputs stay at their defaults');
      return dedupe(code);
    }
    const r = swap(code, (n, t, dup, old) => (dup ? blank(old) : `fn ${n}() -> ${t} { return ${LIVE[n]}; }`));
    let s = r.code,
      extra = '';
    for (const n in TYPE)
      if (!r.seen.has(n) && new RegExp(`\\b${n}\\s*\\(`).test(s)) {
        extra += `fn ${n}() -> ${TYPE[n]} { return ${LIVE[n]}; }\n`;
        r.seen.add(n);
      }
    if (W.data) need.data = true;
    if (W.blend) need.blend = true;
    if (W.level || debug) need.level = true;
    s = s.replace(MAIN, (m) => TABLE + extra + m).replace(AT, (m) => m + ' lodc_load(t, A.pad, i0.w);');
    if (debug) {
      need.debug = true;
      const tail = /var n = mr_n\(N3 \* \(turn \* mr_fin3\((\w+)\.s\.n,/.exec(s);
      const alb = /let alb = saturate\([^;]*\);/;
      if (tail && alb.test(s)) {
        const v = tail[1];
        let head = s.slice(0, tail.index),
          rest = s.slice(tail.index);
        head += `let lodc_c = lodc_color(lodc_lb.x); let lodc_n = mr_n(N3 * (turn * no), Vw); let lodc_s = 0.25 + 0.75 * saturate(dot(lodc_n, normalize(Vw + OF.up.xyz * 0.6 + OF.right.xyz * 0.3)));\n  `;
        rest = rest
          .replace(alb, 'let alb = lodc_c * 0.05;')
          .replace(/let em = clamp\([^;]*\);/, 'let em = lodc_c * lodc_s * 0.9 / max(OF.jit.w, 1e-4);')
          .replace(tail[0], `var n = mr_n(N3 * (turn * mr_fin3(no,`)
          .replace(
            new RegExp(`\\b${v}\\.(s\\.rough|s\\.metal|s\\.f0|occl|selfShadow|s\\.aniso|s\\.coat|s\\.sheen)\\b`, 'g'),
            (_, k) => (k === 's.rough' ? '0.9' : k === 'occl' ? '1.0' : '0.0'),
          )
          .replace('gp_source(A.part + 1u,', 'gp_source(0u,');
        s = head + rest;
      } else warn('unknown material resolve tail; debug colours are off');
    }
    need.on = true;
    return s;
  } catch (e) {
    warn('resolve patch failed', e);
    return dedupe(code);
  }
}
