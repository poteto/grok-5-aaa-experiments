const HEAD = /fn\s+vk_shadow\s*\(\s*p:\s*vec3f\s*,\s*n:\s*vec3f\s*,\s*taps:\s*i32\s*\)\s*->\s*f32\s*\{/;
const NEEDS = [
  'vk_lspace',
  'vk_cuv',
  'vk_cascEdge',
  'vk_next',
  'vk_cmp',
  'vk_recv',
  'vk_tap4',
  'vk_spin',
  'vk_dyn',
  'vk_px',
];

export function leanWGSL(cfg = {}) {
  const r = (+(cfg.radius ?? 1.5)).toFixed(3);
  return /* wgsl */ `
fn vk_leanTap(i: i32, q: vec3f, nl3: vec3f, p: vec3f, taps: i32) -> f32 {
  let c = vk_recv(i, q, nl3);
  if (taps <= 1 || frame.viewKind != VIEW_MAIN) {
    return vk_cmp(i, c.xy, c.z) * vk_dyn(i, q, nl3, vec2f(0.92, 0.39), 1);
  }
  let dir = vk_spin(p);
  let foot = distance(p, frame.mainCamPos) * frame.mainPixelAngle / vk_L.cascInfo[i].x;
  let rad = clamp(max(${r} * vk_L.shadow.z / 1.1 * vk_L.shx[0].x, 0.55 * foot), 0.6, 6.0);
  var v = vk_tap4(i, c, dir * (rad * vk_L.shadow.y));
  if (v > 0.0 && vk_L.shx[2].z > 0.5) { v *= vk_dyn(i, q, nl3, dir, taps); }
  return v;
}
fn vk_shadow(p: vec3f, n: vec3f, taps: i32) -> f32 {
  if (vk_L.shadow.w <= 0.0) { return 1.0; }
  let q = vk_lspace(p);
  var i = vk_next(q, 0); if (i < 0) { return 1.0; }
  let nl3 = vec3f(dot(vk_L.ext[0].xyz, n), dot(vk_L.ext[1].xyz, n), dot(vk_L.ext[2].xyz, n));
  let w = (vk_cascEdge(vk_cuv(i, q)) - 0.45) / 0.035;
  if (taps > 1 && w > 0.0 && frameNoise(vk_px(p) + vec2f(17.0, 31.0)) < w) { i = vk_next(q, i + 1); if (i < 0) { return 1.0; } }
  return mix(1.0, vk_leanTap(i, q, nl3, p, taps), vk_L.shadow.w);
}
`;
}

export function leanBase(base, cfg) {
  const m = HEAD.exec(base);
  if (!m) return null;
  if (!NEEDS.every((f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(base))) return null;
  let k = m.index + m[0].length,
    d = 1;
  for (; k < base.length && d; k++) {
    if (base[k] === '{') d++;
    else if (base[k] === '}') d--;
  }
  if (d) return null;
  return base.slice(0, m.index) + leanWGSL(cfg) + base.slice(k);
}

const USES = /(?<![\w.])(shade|lightSurface|shadeColor|sunShadow|vk_shadeAA|vk_lightAA|vk_colorAA)\s*\(/;
const TURF = /grass|blade|meadow|flower|weed|reed|straw|herb|clover|fern|lawn|turf|sward|tuft|dandelion/i;
const SHRUB = /shrub|bush|juniper|scrub|hedge|thicket|sapling|bramble|heather/i;

export function plantKind(E, o) {
  const label = String(o.label || ''),
    cut = label.indexOf('/');
  if (cut < 0) return null;
  const owner = label.slice(0, cut),
    name = label.slice(cut + 1);
  const part = (E.parts || []).find((p) => p.name === owner);
  if (!part || part.standin) return null;
  if (/^interior/.test(owner) || part.slot === 'interior' || part.mod?.interior === true) return null;
  if (/^set-lod/.test(owner)) return null;
  if (!/^set-/.test(owner) && part.slot !== 'grass') return null;
  if (o.contactClass !== undefined && o.contactClass !== null)
    return o.contactClass === 'turf' || o.contactClass === 'shrub' ? o.contactClass : null;
  if (/^set-(trees|build|rock)/.test(owner)) return null;
  return SHRUB.test(name) ? 'shrub' : TURF.test(name) ? 'turf' : null;
}

function hub(E, P) {
  if (P.lean) return P.lean;
  const build = E.pipeline;
  const H = (P.lean = { rules: [], bases: new Map(), made: new Map() });
  H.twin = !!E.host?.options?.dspeedLightTwin;
  E.dspeedLean = (base, key) => {
    if (!H.bases.has(key)) H.bases.set(key, leanBase(base, H.rules.find((r) => r.name === key)?.cfg));
    return H.bases.get(key) || base;
  };
  E.pipeline = async (o, extra) => {
    if (
      !o ||
      typeof o.code !== 'string' ||
      o.shim ||
      o.shadowOnly ||
      (o.pass || 'opaque') !== 'opaque' ||
      !USES.test(o.code)
    )
      return build(o, extra);
    const kind = plantKind(E, o),
      rule = kind && H.rules.find((r) => r.kinds.includes(kind));
    if (!rule) return build(o, extra);
    const full = H.twin || !rule.on ? build(o, extra) : null;
    full?.catch(() => {});
    let lean;
    try {
      lean = await build({ ...o, dspeedLean: rule.name }, extra);
    } catch (e) {
      rule.failed.push(o.label);
      return full || build(o, extra);
    }
    if (!H.bases.get(rule.name)) return lean;
    const rec = { rule, lean: lean.pipeline, full: full ? (await full).pipeline : null };
    H.made.set(rec.lean, rec);
    rule.labels.add(o.label);
    return { ...lean, pipeline: rule.on ? rec.lean : rec.full, dspeedLeanRec: rec };
  };
  H.apply = () => {
    const inside = P.indoors();
    for (const d of E.draws) {
      const rec = d.dspeedLeanRec || H.made.get(d.pipeline);
      if (!rec || !rec.full) continue;
      if (d.pipeline !== rec.lean && d.pipeline !== rec.full) continue;
      d.pipeline = rec.rule.on && !inside ? rec.lean : rec.full;
    }
  };
  let was = null;
  E.modules.unshift({
    name: 'host.dspeedLight',
    beforeOpaque() {
      const now = P.indoors();
      if (now !== was) {
        was = now;
        H.apply();
      }
    },
  });
  return H;
}

export function install(E, r) {
  if (typeof E.pipeline !== 'function') return r.skip('no pipeline builder');
  if (!leanBase(E.wgsl?.shared || '', r.cfg)) return r.skip('shadow lookup has an unfamiliar shape');
  const H = hub(E, r.P);
  const rule = { name: r.name, cfg: r.cfg, kinds: r.cfg.kinds, on: r.on, labels: new Set(), failed: [] };
  if (r.cfg.twin) H.twin = true;
  H.rules.push(rule);
  r.late(() => {
    if (!rule.labels.size)
      return r.skip(rule.failed.length ? 'compact filter failed to compile' : 'no such plants drawn');
    const info = {
      draws: [...rule.labels],
      ...(rule.failed.length && { failed: rule.failed }),
      ...(H.twin && { twin: true }),
    };
    if (H.twin)
      r.toggle((v) => {
        rule.on = v;
        H.apply();
      });
    if (rule.on) r.ok(info);
    else r.idle(info);
  });
}
