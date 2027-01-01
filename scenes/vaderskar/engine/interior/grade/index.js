import { createGrade, POST_PARAMS } from './grade.js';
import { REPLACED } from '../look.js';
import SETTINGS from './settings.js';

export const REF = {
  post: {
    ...Object.fromEntries(Object.entries(POST_PARAMS).map(([k, d]) => [k, d.value ?? d])),
    'post.highlights': 0.845,
  },
  sun: 1.08,
  ambient: 0.969,
  ambientSat: 0.5,
  meter: 0.6,
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const pi = (v) => v.map((x) => x * Math.PI);
const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(6)).join(', ')})`;

export function refColors(E, dir) {
  const S = E.light.skyFor(Array.from(dir).slice(0, 3)),
    c = S.skyColor,
    l = lum(c);
  const sun = S.sunColor.map((v) => v * REF.sun),
    sky = c.map((v) => (l + (v - l) * REF.ambientSat) * REF.ambient);
  return { color: sun, irradiance: pi(sun), sky: { color: sky, irradiance: pi(sky), ground: S.groundColor.slice() } };
}

function gradeCtx(E, ctx, C) {
  ctx.exposure = REF.post['post.exposure'];
  Object.assign(ctx.sun, { color: C.color.slice(), irradiance: C.irradiance.slice(), sky: { ...C.sky } });
  ctx.sky = { ...C.sky };
  const kept = Object.fromEntries(Object.entries(ctx.savedParams || {}).filter(([k]) => !/^(post|light)\./.test(k)));
  ctx.savedParams = { ...kept, 'post.highlights': REF.post['post.highlights'], 'light.ambient': REF.ambient };
  if (Array.isArray(ctx.suns))
    ctx.suns = ctx.suns.map((s) => {
      const o = {};
      for (const k of Object.keys(s)) if (!['color', 'irradiance', 'sky'].includes(k)) o[k] = s[k];
      let c = null;
      for (const k of ['color', 'irradiance', 'sky'])
        Object.defineProperty(o, k, { enumerable: true, get: () => (c ||= refColors(E, s.dir))[k] });
      return o;
    });
}

export const gradeCode = (code, C) =>
  code.replace(/(?<![\w.])frame\.sunColor\b/g, v3(C.color)).replace(/(?<![\w.])frame\.skyColor\b/g, v3(C.sky.color));

export async function installGraded(E, install) {
  const st = E.layout.interior;
  if (st) st.cfg = { ...SETTINGS, ...st.cfg };
  const I = await install(E);
  if (!I || I.cfg.grade === false) return I;
  const part = E.parts.find((p) => p.name === I.part),
    C = refColors(E, E.sun);
  const init = part.mod.init,
    build = E.pipeline;
  part.mod = {
    ...part.mod,
    init: (ctx) => {
      gradeCtx(E, ctx, C);
      return init(ctx);
    },
  };
  E.pipeline = (o, extra) =>
    build(
      String(o.label || '').startsWith(part.name + '/') && typeof o.code === 'string' && !o.shim
        ? { ...o, code: gradeCode(o.code, C) }
        : o,
      extra,
    );
  const compiling = createGrade(E.g, E.post, E.host.format);
  compiling.catch(() => {});
  const late = async () => attachGrade(E, I, await compiling);
  late.label = 'interior.grade';
  E.lateInit.push(late);
  return I;
}

function attachGrade(E, I, G) {
  const P = E.host.params.values,
    opt = I.cfg.grade && typeof I.cfg.grade === 'object' ? I.cfg.grade : {};
  const K = (I.grade = { on: true, trim: opt.trim ?? 1, post: { ...REF.post, ...(opt.post || {}) } });
  const lookAt = E.lookAt;
  E.lookAt = (cam) => {
    const r = lookAt(cam);
    if (!K.on || !r?.interior) return r;
    const host = P['post.exposure'] * E.light.meter(P),
      ref = K.post['post.exposure'] * E.light.meter({ 'light.meter': REF.meter });
    return { ...r, exposure: (r.exposure ?? 1) * (ref / host) * K.trim * (r.trim ?? 1) };
  };
  const hostPost = I.post;
  I.post = (f, enc, c, Pm) => {
    if (!K.on || !I.active) return hostPost(f, enc, c, Pm);
    const Q = { ...Pm, ...K.post, 'post.taa': Pm['post.taa'] };
    for (const k of REPLACED) if (I.look[k] !== undefined) Q['post.' + k] = I.look[k];
    return G.render(f, enc, c, Q);
  };
  E.modules.push({
    dispose() {
      G.dispose();
    },
  });
}
