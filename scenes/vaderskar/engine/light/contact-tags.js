import { setKind } from './sets.js';

export const CLASS = { ground: 1, turf: 2, shrub: 3, solid: 4, tree: 5 };
const TURF =
  /grass|blade|meadow|flower|weed|reed|straw|herb|clover|fern|lawn|turf|sward|tuft|dandelion|litter|decal|moss|lichen|clad|sedum|canopy/i;
const SHRUB = /shrub|bush|juniper|scrub|hedge|thicket|sapling|bramble|heather/i;
const ROCK = /rock|stone|boulder|pebble|cobble|scatter|outcrop|erratic|stump|driftwood/i;
const SKIP = /gull|bird|particle|spray|foam|insect|butterfl|mote|dust|cloud|smoke|flag|cloth|rain|splash|backdrop/i;

export function classOf(slot, label, casts) {
  if (SKIP.test(label)) return 0;
  {
    const k = setKind(slot, label, casts);
    if (k) return CLASS[k];
  }
  if (slot === 'terrain')
    return /^(ground|terrain|draw|surface|land)/i.test(label)
      ? CLASS.ground
      : TURF.test(label)
        ? CLASS.turf
        : ROCK.test(label)
          ? CLASS.solid
          : CLASS.ground;
  if (slot === 'grass') return SHRUB.test(label) || (casts && !TURF.test(label)) ? CLASS.shrub : CLASS.turf;
  if (slot === 'buildings') return CLASS.solid;
  if (slot === 'trees') return SHRUB.test(label) ? CLASS.shrub : CLASS.tree;
  if (slot === 'water') return 0;
  const both = slot + ' ' + label;
  if (ROCK.test(both)) return CLASS.solid;
  if (SHRUB.test(both)) return CLASS.shrub;
  if (TURF.test(both)) return CLASS.turf;
  return 0;
}

function splitArgs(s) {
  const out = [];
  let d = 0,
    cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '<') d++;
    if (ch === ')' || ch === '>') d--;
    if (ch === ',' && !d) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((a) => a.trim()).filter(Boolean);
}

function shareGain(shim, code) {
  if (!shim || !/direct share from brightness/.test(shim) || /\bgOutA?L\s*\(/.test(code)) return 1;
  const cap = +(/share\s*\*\s*(0?\.\d+)\s*\)/.exec(shim)?.[1] || 1);
  return cap > 0.3 && cap < 0.92 ? 0.92 / cap : 1;
}

export function tagCode(code, shim, entry, cls) {
  const re = new RegExp(`@fragment\\s+fn\\s+${entry}\\s*\\(`);
  const m = re.exec(code);
  if (!m) return null;
  let i = m.index + m[0].length,
    d = 1;
  const a0 = i;
  while (d && i < code.length) {
    const c = code[i++];
    if (c === '(') d++;
    else if (c === ')') d--;
  }
  const args = code.slice(a0, i - 1),
    open = code.indexOf('{', i);
  const ret = /^\s*->\s*(\w+)\s*$/.exec(code.slice(i, open))?.[1];
  if (!ret) return null;
  const host = shim ? 'vkx_SurfaceOut' : 'SurfaceOut';
  if (ret !== host) {
    const al = new RegExp(`alias\\s+${ret}\\s*=\\s*(?:vkx_)?SurfaceOut\\s*;`);
    if (!(shim ? al.test(shim) || new RegExp(`alias\\s+${ret}\\s*=\\s*vkx_SurfaceOut\\s*;`).test(code) : al.test(code)))
      return null;
  }
  if (!shim && /struct\s+SurfaceOut\b/.test(code)) return null;
  const inner = [],
    names = [];
  if (/\/\/|\/\*/.test(args)) return null;
  for (const a of splitArgs(args)) {
    const s = a.replace(/@\w+(\s*\([^)]*\))?/g, '').trim(),
      k = /^(\w+)\s*:\s*(.+)$/s.exec(s);
    if (!k) return null;
    inner.push(s);
    names.push(k[1]);
  }
  const fr = shim ? 'vkx_frame' : 'frame',
    gain = shareGain(shim, code);
  const sh = gain === 1 ? 'saturate(cs_s)' : `min(max(cs_s, 0.0) * ${gain.toFixed(3)}, 0.92)`;
  return (
    code.slice(0, m.index) +
    `fn cs_tagged(${inner.join(', ')}) -> ${ret} ` +
    code.slice(open) +
    `
@fragment fn ${entry}(${args}) -> ${ret} {
  var cs_o = cs_tagged(${names.join(', ')});
  if (${fr}.viewKind == 0.0 && !vk_DEPTH_ONLY) {
    let cs_s = cs_o.vk_aux.z; cs_o.vk_aux.z = ${(4 * cls).toFixed(1)} + select(${sh}, 2.0, cs_s < -0.01);
  }
  return cs_o;
}
`
  );
}

export function installTags(E) {
  const stats = { tagged: {}, skipped: [] };
  if (typeof E.pipeline !== 'function' || !Array.isArray(E.parts) || !/vk_aux/.test(E.wgsl?.output?.({}) || ''))
    return stats;
  const build = E.pipeline;
  E.pipeline = async (o, extra) => {
    const label = String(o.label || ''),
      cut = label.indexOf('/');
    if (
      cut < 0 ||
      (o.pass || 'opaque') !== 'opaque' ||
      o.shadowOnly ||
      typeof o.code !== 'string' ||
      o.depthWrite === false ||
      o.contactClass === 0
    )
      return build(o, extra);
    const part = E.parts.find((p) => p.name === label.slice(0, cut));
    const cls = !part
      ? 0
      : CLASS[o.contactClass] ||
        classOf(/^set-/.test(part.name) ? part.name : part.slot || part.name, label.slice(cut + 1), !!o.shadow);
    if (!cls) return build(o, extra);
    let code = null;
    try {
      code = tagCode(o.code, o.shim, o.fs || 'fs', cls);
    } catch {
      code = null;
    }
    if (!code) {
      stats.skipped.push(label);
      return build(o, extra);
    }
    try {
      const r = await build({ ...o, code }, extra);
      stats.tagged[label] = cls;
      return r;
    } catch (e) {
      stats.skipped.push(label);
      stats.error = String(e.message || e).slice(0, 300);
      return build(o, extra);
    }
  };
  stats.remove = () => {
    E.pipeline = build;
  };
  return stats;
}
