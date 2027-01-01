//
//
import * as A from './api.js';
import { unpackCharacter } from './chars_rig.js';
import * as AD from './chars_adapt.js';
import * as SOFT from './chars_soft.js';
export {
  softBody,
  pressDeformer,
  jointHelpers,
  PRESETS as PRESS_PRESETS,
  makeFolds,
  jointLimits,
  SUIT_LIMITS,
} from './chars_soft.js';
export {
  createRig,
  clip,
  keys as poseKeys,
  autoWeights,
  smoothNormals,
  packCharacter,
  unpackCharacter,
} from './chars_rig.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const f32 = (a) => (a instanceof Float32Array ? a : Float32Array.from(a));
const ID = A.m4id();

//
const REG = (globalThis[Symbol.for('of.chars')] ||= { pending: [], shading: '', config: {} });
/*                                                                                                                                   */
export function characterConfig(o) {
  Object.assign(REG.config, o);
  return REG.config;
}
/** WGSL defining fn ch_hook(...), as in lib/chars_hook.js. Call in prepare() or a layer's setup(). */
export function characterShading(wgsl) {
  REG.shading = wgsl || '';
}
export const registry = REG;

//
/*                                                  */
export const CHARACTER_MATERIALS = {
  suit: { color: [0.62, 0.61, 0.58], rough: 0.82, sheen: 0.5, weave: 1 },
  suitGrey: { color: [0.16, 0.165, 0.17], rough: 0.75, sheen: 0.4, weave: 1 },
  suitDark: { color: [0.035, 0.036, 0.04], rough: 0.7, sheen: 0.3, weave: 0.8 },
  strap: { color: [0.3, 0.29, 0.27], rough: 0.85, sheen: 0.3, weave: 1.4 },
  shell: { color: [0.66, 0.66, 0.64], rough: 0.38, coat: 0.3, coatRough: 0.2 },
  glove: { color: [0.2, 0.2, 0.21], rough: 0.65 },
  rubber: { color: [0.03, 0.03, 0.032], rough: 0.6 },
  visor: { color: [0.95, 0.66, 0.26], rough: 0.06, metal: 1, tag: 1 },
  visorDark: { color: [0.12, 0.12, 0.13], rough: 0.05, metal: 1, coat: 1, coatRough: 0.04, tag: 1 },
  bearing: { color: [0.72, 0.73, 0.75], rough: 0.3, metal: 1 },
  anodisedBlue: { color: [0.2, 0.32, 0.7], rough: 0.32, metal: 1 },
  anodisedRed: { color: [0.7, 0.16, 0.12], rough: 0.32, metal: 1 },
  led: { color: [0.5, 0.5, 0.5], rough: 0.3, emit: [6, 6, 5.5] },
  flex: { color: [0.12, 0.12, 0.13], rough: 0.8, sheen: 0.4, weave: 1.2 },
  shellDark: { color: [0.05, 0.05, 0.055], rough: 0.4, coat: 0.3, coatRough: 0.2 },
  metalDark: { color: [0.3, 0.31, 0.33], rough: 0.35, metal: 1 },
  boot: { color: [0.25, 0.25, 0.26], rough: 0.7 },
  bag: { color: [0.55, 0.54, 0.5], rough: 0.85, sheen: 0.4, weave: 1.2 },
  tether: { color: [0.5, 0.42, 0.25], rough: 0.8, weave: 1.2 },
  accent: { color: [0.55, 0.06, 0.03], rough: 0.7, weave: 0.8 },
  yoke: { color: [0.45, 0.25, 0.05], rough: 0.45, coat: 0.2, coatRough: 0.25 },
  pad: { color: [0.1, 0.1, 0.11], rough: 0.8, sheen: 0.3, weave: 1 },
  foam: { color: [0.4, 0.4, 0.38], rough: 0.95 },
  fabricGrey: { color: [0.3, 0.3, 0.31], rough: 0.82, sheen: 0.4, weave: 1 },
  charcoal: { color: [0.11, 0.11, 0.12], rough: 0.8, sheen: 0.4, weave: 1.2 },
  quilt: { color: [0.6, 0.58, 0.54], rough: 0.85, sheen: 0.4, weave: 1 },
  yokeB: { color: [0.09, 0.15, 0.26], rough: 0.45, coat: 0.2, coatRough: 0.25 },
  satBody: { color: [0.6, 0.6, 0.58], rough: 0.4, coat: 0.2 },
};
const ALIAS = {
  cloth: 'suit',
  fabric: 'suit',
  stretch: 'flex',
  seam: 'suitGrey',
  helmet: 'shell',
  plastic: 'shell',
  webbing: 'strap',
  bagStrap: 'strap',
  metal: 'bearing',
  chrome: 'bearing',
  zip: 'metalDark',
  sole: 'rubber',
  palm: 'rubber',
  line: 'suitGrey',
  hard: 'shell',
  handle: 'bearing',
  liner: 'foam',
  ortho: 'suit',
  fabricDark: 'charcoal',
  joint: 'charcoal',
  torso: 'shell',
  yokeA: 'yoke',
  slate: 'yokeB',
  bronze: 'visor',
  mirror: 'visor',
};
export const knowsMaterial = (k) => !!(CHARACTER_MATERIALS[k] || ALIAS[k]);
const KINDS = {
  fabric: { rough: 0.8, sheen: 0.4, weave: 1 },
  stretch: { rough: 0.8, sheen: 0.4, weave: 1.2 },
  cloth: { rough: 0.8, sheen: 0.4, weave: 1 },
  webbing: { rough: 0.85, sheen: 0.3, weave: 1.4 },
  rubber: { rough: 0.6 },
  shell: { rough: 0.38, coat: 0.3, coatRough: 0.2 },
  plastic: { rough: 0.4 },
  metal: { rough: 0.3, metal: 1 },
  visor: { rough: 0.06, metal: 1, tag: 1 },
  lamp: { rough: 0.3 },
  zip: { rough: 0.4, metal: 0.6 },
  foil: { rough: 0.25, metal: 1 },
  solar: { rough: 0.15, coat: 1, coatRough: 0.05 },
  foam: { rough: 0.95 },
  hard: { rough: 0.38, coat: 0.3, coatRough: 0.2 },
};
const KIND_COLOR = {
  visor: [0.95, 0.66, 0.26],
  foil: [0.9, 0.62, 0.25],
  solar: [0.03, 0.04, 0.1],
  rubber: [0.03, 0.03, 0.032],
  zip: [0.3, 0.31, 0.33],
  metal: [0.72, 0.73, 0.75],
};
/*                                                                                  */
const DEFINED = new Set();
export function defineMaterials(table) {
  for (const k in table) DEFINED.add(k);
  Object.assign(CHARACTER_MATERIALS, table);
}
/** Named shading functions: defineShaders({ gold: 'fn gold(s: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {...}' }), used by material.shader. */
export function defineShaders(table) {
  Object.assign((REG.shaders ||= {}), table);
}

function rgb(c, d = [1, 1, 1]) {
  if (c == null) return d;
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    let h = c.replace('#', '');
    if (h.length === 3) h = [...h].map((x) => x + x).join('');
    const n = parseInt(h, 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  }
  return [+c[0], +c[1], +c[2]];
}
//
export const SUIT_FAMILIES = {
  suit: 'suit',
  fabric: 'suit',
  cloth: 'suit',
  visor: 'visor',
  shell: 'shell',
  hard: 'shell',
};
export const familyOf = (t) => (!t ? null : typeof t === 'string' ? t : t.family || t.kind || null);
/*                                                                                */
export const suitFamily = (t) => SUIT_FAMILIES[familyOf(t)] || null;
export function fromTag(t) {
  if (!t) return null;
  const o = typeof t === 'string' ? { family: t } : t,
    f = suitFamily(t);
  if (f === 'visor') {
    const k = o.tint ?? o.color,
      c =
        { gold: [0.95, 0.66, 0.26], dark: [0.12, 0.12, 0.13], silver: [0.85, 0.86, 0.88] }[k] ||
        (k && (typeof k !== 'string' || k[0] === '#') ? rgb(k) : [0.95, 0.66, 0.26]);
    return { ...CHARACTER_MATERIALS.visor, color: c, ...(o.rough != null ? { rough: o.rough } : {}) };
  }
  if (!f) return null;
  const r = {
    ...(f === 'shell' ? CHARACTER_MATERIALS.shell : { ...CHARACTER_MATERIALS.suit, ...(KINDS[o.kind] || {}) }),
  };
  if (f === 'shell' && o.kind === 'metal') Object.assign(r, CHARACTER_MATERIALS.bearing, { coat: 0 });
  if (f === 'shell' && o.kind === 'rubber') Object.assign(r, CHARACTER_MATERIALS.rubber, { coat: 0 });
  if (o.kind === 'rubber') {
    delete r.weave;
    delete r.sheen;
  }
  for (const k of ['color', 'rough', 'metal', 'sheen', 'coat', 'coatRough', 'weave', 'bump'])
    if (o[k] != null) r[k] = o[k];
  return r;
}
/*                                                                                */
export function withTag(m, tag) {
  if (!tag || m.engine != null || m.fxSurface !== undefined) return m;
  const fx = fromTag(tag);
  if (!fx) return m;
  const t = typeof tag === 'string' ? {} : tag,
    o = { ...m };
  if (!m.given || m.named) {
    if (
      !m.given ||
      t.color != null ||
      t.tint != null ||
      (suitFamily(tag) === 'visor') !== ((m.metal ?? 0) > 0.5 && (m.rough ?? 1) < 0.15)
    )
      return { ...resolveMaterial({ fxSurface: tag }), fxSurface: undefined, given: undefined };
    return m;
  }
  for (const k of ['color', 'rough', 'metal', 'sheen', 'coat', 'coatRough'])
    if (t[k] != null && m.given[k] == null) o[k] = fx[k];
  if (suitFamily(tag) === 'visor') for (const k of ['color', 'rough', 'metal']) if (m.given[k] == null) o[k] = fx[k];
  return o;
}
const ENGINE_KEYS = ['finish', 'finishId', 'base', 'role', 'user', 'engine'];
/*                                                                                            */
export function resolveMaterial(spec) {
  if (spec == null) return { ...CHARACTER_MATERIALS.suit };
  if (typeof spec === 'string') {
    const k = CHARACTER_MATERIALS[spec] ? spec : ALIAS[spec];
    if (!k) return { engine: spec };
    const m = resolveMaterial(CHARACTER_MATERIALS[k]);
    if (m.given && !DEFINED.has(k)) m.named = k;
    return m;
  }
  if (typeof spec === 'number') return { engine: spec };
  if (isObj(spec.stage)) {
    const { stage, ...own } = spec;
    spec = {
      ...own,
      ...(own.fxSurface === undefined && stage.fxSurface !== undefined ? { fxSurface: stage.fxSurface } : {}),
    };
  }
  if (isObj(spec.part)) {
    const { part, ...own } = spec;
    const fx = part.fxSurface ?? spec.fxSurface;
    //
    if (fx !== undefined && Object.keys(part).every((k) => k === 'fxSurface'))
      return resolveMaterial({ ...own, fxSurface: fx });
    //
    if (part.finish == null && part.finishId == null && part.base == null && part.user == null && part.role == null) {
      const { fxSurface, ...raw } = part;
      return { ...resolveMaterial({ ...own, ...(fx !== undefined ? { fxSurface: fx } : {}) }), raw };
    }
    return {
      engine: { ...part, ...(fx !== undefined ? { fxSurface: fx } : {}) },
      tag: spec.tag,
      params: spec.params,
      shader: spec.shader,
      fxSurface: fx,
      maps: spec.maps ?? spec.map,
      given: own,
    };
  }
  if (spec.engine !== false && ENGINE_KEYS.some((k) => spec[k] != null && spec[k] !== false)) {
    const {
      maps,
      map,
      normalStrength,
      normalFlipY,
      uvScale,
      detail,
      detailScale,
      detailStrength,
      weave,
      tag,
      params,
      aoStrength,
      engine,
      rough,
      metal,
      shader,
      ...rest
    } = spec;
    return {
      shader,
      fxSurface: spec.fxSurface,
      given: spec,
      mapRough: spec.mapRough,
      uvMetres: spec.uvMetres,
      maps: maps ?? map,
      normalStrength,
      normalFlipY,
      uvScale,
      detail,
      detailScale,
      detailStrength,
      weave,
      tag,
      params,
      aoStrength,
      rough,
      metal,
      engine: engine && engine !== true ? engine : rest,
    };
  }
  const pre = spec.preset || spec.like,
    fx = fromTag(spec.fxSurface);
  const base = pre
    ? CHARACTER_MATERIALS[CHARACTER_MATERIALS[pre] ? pre : ALIAS[pre]] || {}
    : KINDS[spec.kind] || fx || {};
  const m = { ...(fx || {}), ...base, ...(fx && !pre ? fx : {}), ...spec, given: spec };
  if (m.color == null && KIND_COLOR[spec.kind] && (m.albedo ?? m.baseColor) == null) m.color = KIND_COLOR[spec.kind];
  if (m.weave > 0 && m.weave < 0.05) {
    m.weavePitch = m.weave;
    m.weave = m.bump ?? 1;
  } else if (m.bump != null && m.weave) m.weave *= m.bump;
  if (spec.kind === 'lamp' && m.emit == null) m.emit = rgb(m.color).map((v) => v * 6);
  if (m.rough == null && m.roughness != null) m.rough = m.roughness;
  if (m.metal == null && (m.metalness ?? m.metallic) != null) m.metal = m.metalness ?? m.metallic;
  if (m.color == null && (m.albedo ?? m.baseColor) != null) m.color = m.albedo ?? m.baseColor;
  return m;
}

//
function faceNormals(P, I, group, nG) {
  const acc = new Float32Array(nG * 3);
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]];
    const a = v[0] * 3,
      b = v[1] * 3,
      c = v[2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      wx = P[c] - P[a],
      wy = P[c + 1] - P[a + 1],
      wz = P[c + 2] - P[a + 2];
    let nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l <= 1e-14) continue;
    nx /= l;
    ny /= l;
    nz /= l;
    for (let k = 0; k < 3; k++) {
      const o = v[k] * 3,
        p = v[(k + 1) % 3] * 3,
        q = v[(k + 2) % 3] * 3;
      const e1 = [P[p] - P[o], P[p + 1] - P[o + 1], P[p + 2] - P[o + 2]],
        e2 = [P[q] - P[o], P[q + 1] - P[o + 1], P[q + 2] - P[o + 2]];
      const d = (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / (Math.hypot(...e1) * Math.hypot(...e2) || 1);
      const w = Math.acos(Math.max(-1, Math.min(1, d))),
        g = (group ? group[v[k]] : v[k]) * 3;
      acc[g] += nx * w;
      acc[g + 1] += ny * w;
      acc[g + 2] += nz * w;
    }
  }
  for (let i = 0; i < acc.length; i += 3) {
    const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]);
    if (l > 1e-12) {
      acc[i] /= l;
      acc[i + 1] /= l;
      acc[i + 2] /= l;
    }
  }
  return acc;
}

//
function weld(P, N, n, tol, cosT) {
  const group = new Int32Array(n),
    head = new Map(),
    next = new Int32Array(n).fill(-1),
    reps = [];
  const inv = 1 / tol;
  for (let i = 0; i < n; i++) {
    const x = Math.round(P[i * 3] * inv),
      y = Math.round(P[i * 3 + 1] * inv),
      z = Math.round(P[i * 3 + 2] * inv);
    const key = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    let g = -1;
    const h = head.get(key);
    for (let r = h ?? -1; r >= 0; r = next[r]) {
      const j = reps[r];
      if (
        Math.abs(P[j * 3] - P[i * 3]) > tol ||
        Math.abs(P[j * 3 + 1] - P[i * 3 + 1]) > tol ||
        Math.abs(P[j * 3 + 2] - P[i * 3 + 2]) > tol
      )
        continue;
      if (N && N[j * 3] * N[i * 3] + N[j * 3 + 1] * N[i * 3 + 1] + N[j * 3 + 2] * N[i * 3 + 2] < cosT) continue;
      g = r;
      break;
    }
    if (g < 0) {
      g = reps.length;
      reps.push(i);
      next[g] = h ?? -1;
      head.set(key, g);
    }
    group[i] = g;
  }
  return { group, nG: reps.length };
}

function tangents(P, N, UV, I, n) {
  const T = new Float32Array(n * 3),
    B = new Float32Array(n * 3),
    out = new Float32Array(n * 4);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const s1 = UV[b * 2] - UV[a * 2],
      t1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      s2 = UV[c * 2] - UV[a * 2],
      t2 = UV[c * 2 + 1] - UV[a * 2 + 1];
    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    for (let k = 0; k < 3; k++) {
      const e1 = P[b * 3 + k] - P[a * 3 + k],
        e2 = P[c * 3 + k] - P[a * 3 + k],
        tv = (e1 * t2 - e2 * t1) * r,
        bv = (e2 * s1 - e1 * s2) * r;
      T[a * 3 + k] += tv;
      T[b * 3 + k] += tv;
      T[c * 3 + k] += tv;
      B[a * 3 + k] += bv;
      B[b * 3 + k] += bv;
      B[c * 3 + k] += bv;
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      nx = N[o],
      ny = N[o + 1],
      nz = N[o + 2];
    let x = T[o],
      y = T[o + 1],
      z = T[o + 2];
    const d = x * nx + y * ny + z * nz;
    x -= nx * d;
    y -= ny * d;
    z -= nz * d;
    const l = Math.hypot(x, y, z);
    if (l < 1e-12) {
      out[i * 4 + 3] = 1;
      continue;
    }
    x /= l;
    y /= l;
    z /= l;
    const cx = ny * z - nz * y,
      cy = nz * x - nx * z,
      cz = nx * y - ny * x;
    out[i * 4] = x;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = z;
    out[i * 4 + 3] = cx * B[o] + cy * B[o + 1] + cz * B[o + 2] < 0 ? -1 : 1;
  }
  return out;
}

//
const MADE = new WeakMap();
const pick = (o, ...ks) => {
  for (const k of ks) if (o[k] != null) return o[k];
  return undefined;
};

//
function boneList(b) {
  if (b?.bones) b = b.bones;
  else if (b?.joints && !b.positions) b = b.joints;
  if (isObj(b)) b = Object.entries(b).map(([name, v]) => (isObj(v) ? { name, ...v } : { name, at: v }));
  return list(b).map((q) =>
    Array.isArray(q) ? { name: q[0], parent: q[1], at: q[2] } : typeof q === 'string' ? { name: q } : q,
  );
}
//
function skinIn(m, g, names, perPiece) {
  let J =
      pick(m, 'skinIndex', 'boneIndices', 'skinJoints', 'jointIndices', 'skinIndices') ??
      pick(g, 'skinIndex', 'boneIndices', 'skinJoints', 'jointIndices', 'skinIndices'),
    W =
      pick(m, 'weights', 'skinWeight', 'boneWeights', 'skinWeights') ??
      pick(g, 'weights', 'skinWeight', 'boneWeights', 'skinWeights');
  if (!J && m.joints && typeof m.joints[0] === 'number') J = m.joints;
  let table = null;
  if (isObj(m.skin) && m.skin.joints && m.skin.weights) {
    table = m.skin.names;
    J = m.skin.joints;
    W = m.skin.weights;
  } else if (J && Array.isArray(m.bones || m.jointNames) && perPiece)
    table = (m.bones || m.jointNames).map((b) => b?.name ?? b);
  if (isObj(W)) {
    table = W.joints || W.bones || W.names;
    J = W.index || W.indices || W.idx;
    W = W.weight || W.weights || W.w;
  }
  if (!J || !W) return {};
  if (table) {
    const map = table.map((n) => (typeof n === 'number' ? n : Math.max(0, names.indexOf(n))));
    J = Uint16Array.from(J, (j) => map[j] ?? 0);
  }
  return { J, W };
}
function mergeMeshes(c) {
  //
  const own = isObj(c.materials) ? c.materials : null;
  const M = c.meshes
    .filter((m) => m && (m.model || (m.mesh || m).positions?.length))
    .map((m) => {
      if (m.model) m = { ...m.model, ...m, mesh: m.model.mesh, parts: m.model.parts, meta: m.model.meta };
      if (c.solver && m.skin && !m.joints && (typeof m.skin === 'string' || Array.isArray(m.skin))) {
        const s = AD.chainSkin(c.solver, m);
        if (s) m = { ...m, ...s, bones: undefined };
      }
      if (own) {
        const k = m.material ?? m.mat,
          v = own[m.name] ?? (typeof k === 'string' ? own[k] : undefined);
        if (v !== undefined) m = { ...m, material: v };
      }
      if (m.correctives) m = { ...m, shapes: [...list(m.shapes), ...list(m.correctives).map(AD.corrective)] };
      return m;
    });
  let bones = boneList(c.bones || c.skeleton || (Array.isArray(c.joints) ? c.joints : null));
  if (!bones.length) {
    //
    const seen = new Set();
    for (const m of M) {
      for (const b of [
        m.bone ?? m.joint,
        ...(m.bones || m.jointNames || []),
        ...(m.weights?.joints || m.skin?.names || []),
      ])
        if (typeof (b?.name ?? b) === 'string') seen.add(b?.name ?? b);
    }
    bones = [...seen].map((name) => ({ name }));
  }
  const names = bones.map((b) => b.name);
  const SK = M.map((m) => skinIn(m, m.mesh || m, names, true));
  const K =
    c.influences ||
    Math.min(
      8,
      Math.max(
        4,
        ...M.map((m, i) => (SK[i].J ? Math.round(SK[i].J.length / ((m.mesh || m).positions.length / 3)) : 4)),
      ),
    );
  let n = 0,
    ni = 0;
  for (const m of M) {
    const g = m.mesh || m;
    n += g.positions.length / 3;
    ni += g.indices ? g.indices.length : g.positions.length / 3;
  }
  const out = {
    ...c,
    meshes: undefined,
    influences: K,
    positions: new Float32Array(n * 3),
    normals: new Float32Array(n * 3),
    uvs: new Float32Array(n * 2),
    ao: new Float32Array(n).fill(1),
    indices: new Uint32Array(ni),
    joints: new Uint16Array(n * K),
    weights: new Float32Array(n * K),
    parts: [],
    shapes: [],
    bones,
  };
  const bi = (b) => (typeof b === 'number' ? b : Math.max(0, names.indexOf(b)));
  const shapes = new Map();
  let v0 = 0,
    i0 = 0,
    anyUv = false;
  if (M.some((m) => m.mask || m.mesh?.edges || m.edges)) out.mask = new Float32Array(n).fill(100);
  for (const [mi, m] of M.entries()) {
    const g = m.mesh || m,
      P = f32(g.positions),
      cnt = P.length / 3,
      I = g.indices ? Uint32Array.from(g.indices) : Uint32Array.from({ length: cnt }, (_, i) => i);
    out.positions.set(P, v0 * 3);
    out.normals.set(g.normals || faceNormals(P, I, null, cnt), v0 * 3);
    if (g.uvs) {
      out.uvs.set(g.uvs, v0 * 2);
      anyUv = true;
    }
    if (g.ao) out.ao.set(g.ao, v0);
    const mk = m.mask || g.mask || g.edges;
    if (mk) out.mask.set(mk, v0);
    for (let i = 0; i < I.length; i++) out.indices[i0 + i] = I[i] + v0;
    const { J, W } = SK[mi],
      own = m.bone ?? m.joint,
      mat = m.material ?? m.mat;
    if (J && W) {
      const k = J.length / cnt;
      for (let i = 0; i < cnt; i++)
        for (let q = 0; q < Math.min(k, K); q++) {
          out.joints[(v0 + i) * K + q] = J[i * k + q];
          out.weights[(v0 + i) * K + q] = W[i * k + q];
        }
    } else {
      const b = bi(own ?? 0);
      for (let i = 0; i < cnt; i++) {
        out.joints[(v0 + i) * K] = b;
        out.weights[(v0 + i) * K] = 1;
      }
    }
    const pn = m.name || `part${out.parts.length}`;
    if (m.parts?.length)
      for (const p of m.parts)
        out.parts.push({
          ...p,
          name: p.name ?? pn,
          id: undefined,
          start: (p.start || 0) + i0,
          uv: !!g.uvs,
          ...(mat !== undefined ? { material: mat } : {}),
          ...(p.fxSurface === undefined && (m.fxSurface ?? m.meta?.fxSurface) !== undefined
            ? { fxSurface: m.fxSurface ?? m.meta.fxSurface }
            : {}),
          ...(g !== m && p.material === undefined && p.mat === undefined && mat === undefined
            ? { fromModel: true }
            : {}),
        });
    else
      out.parts.push({
        name: pn,
        start: i0,
        count: I.length,
        material: mat,
        ...(m.fxSurface !== undefined ? { fxSurface: m.fxSurface } : {}),
        skinning: m.skinning,
        normalMode: m.normalMode,
        soft: m.soft,
        uv: !!g.uvs,
      });
    for (const s of list(m.shapes)) {
      let S = shapes.get(s.name);
      if (!S) {
        shapes.set(s.name, (S = { ...s, positions: new Float32Array(n * 3), normals: undefined, indices: undefined }));
        out.shapes.push(S);
      }
      const d = s.positions || s.deltas;
      if (s.indices)
        s.indices.forEach((v, j) => {
          for (let q = 0; q < 3; q++) S.positions[(v0 + v) * 3 + q] = d[j * 3 + q];
        });
      else S.positions.set(d, v0 * 3);
      if (s.normals) {
        S.normals ||= new Float32Array(n * 3);
        if (s.indices)
          s.indices.forEach((v, j) => {
            for (let q = 0; q < 3; q++) S.normals[(v0 + v) * 3 + q] = s.normals[j * 3 + q];
          });
        else S.normals.set(s.normals, v0 * 3);
      }
    }
    v0 += cnt;
    i0 += I.length;
  }
  if (!anyUv) out.uvs = undefined;
  out.shapes.push(...list(c.shapes), ...list(c.correctives).map(AD.corrective));
  out.correctives = undefined;
  return out;
}

/* 
                                                                                                                                      
                                                  
 */
export function character(src) {
  if (src?.__char) return src;
  if (MADE.has(src)) return MADE.get(src);
  const key = src;
  if (Array.isArray(src)) src = { meshes: src };
  if (!src.meshes && (src.pieces || (src.mesh && Array.isArray(src.mesh))))
    src = { ...src, meshes: src.pieces || src.mesh, mesh: undefined };
  if (AD.solves(src.skeleton)) src = { ...src, solver: src.skeleton, bones: src.bones || src.skeleton.bones };
  if (typeof src.bones === 'function') src = { ...src, bones: undefined };
  if (!src.meshes && isObj(src.materials)) {
    const own = src.materials,
      f = (k) => (typeof k === 'string' && own[k] !== undefined ? own[k] : k);
    src = {
      ...src,
      material: f(src.material ?? src.mat),
      parts:
        src.parts?.map?.((p) => {
          const v = own[p.name] ?? f(p.material ?? p.mat);
          return v === undefined ? p : { ...p, material: v };
        }) ?? src.parts,
    };
  }
  let c = src.meshes ? mergeMeshes(src) : src;
  const model = c.mesh?.positions ? c : c.model?.mesh ? c.model : null,
    G = model ? model.mesh : c;
  const name = c.name || model?.name || 'character';
  let P = f32(G.positions),
    n = P.length / 3;
  let I = G.indices ? Uint32Array.from(G.indices) : Uint32Array.from({ length: n }, (_, i) => i);
  let N = G.normals ? Float32Array.from(G.normals) : null,
    UV = pick(G, 'uvs', 'uv') ? f32(pick(G, 'uvs', 'uv')) : null,
    AO = G.ao ? f32(G.ao) : null,
    MK = pick(c, 'mask', 'edges') ?? G.edges;
  MK = MK ? f32(MK) : null;
  const get = (...k) => pick(c, ...k) ?? pick(G, ...k);
  //
  let bones = boneList(
    c.bones || c.skeleton || (!model && Array.isArray(c.joints) && typeof c.joints[0] === 'object' ? c.joints : null),
  );
  let { J, W } = skinIn(
    c,
    G,
    bones.map((b) => b.name),
  );
  if (!bones.length && model?.joints?.length && !J)
    bones = [
      { name: 'root', parent: -1, at: [0, 0, 0] },
      ...model.joints.map((j) => ({
        name: j.name,
        parent: j.parent || 'root',
        at: j.pivot || j.origin || j.position || [0, 0, 0],
      })),
    ];
  if (!bones.length) bones = [{ name: 'root', parent: -1, at: [0, 0, 0] }];
  const bIndex = new Map(bones.map((b, i) => [b.name ?? String(i), i]));
  const invBind = c.inverseBind || c.invBind;
  bones = bones.map((b, i) => {
    let parent = b.parent ?? -1;
    if (typeof parent === 'string') parent = bIndex.get(parent) ?? -1;
    if (parent >= i) {
      if (c.solver || c.skinIndex) parent = -1;
      else throw new Error(`character ${name}: bone ${b.name ?? i} comes before its parent`);
    }
    const bind = [b.bind, b.rest, b.matrix].find((m) => m && m.length === 16), //
      ib =
        b.inverseBind ||
        b.invBind ||
        (invBind ? (typeof invBind[0] === 'number' ? invBind.slice(i * 16, i * 16 + 16) : invBind[i]) : null);
    let at = b.at || b.head || b.position || b.pos || b.pivot || [0, 0, 0],
      inv;
    if (ib) {
      inv = f32(ib);
      const w = A.m4inv(inv);
      at = [w[12], w[13], w[14]];
    } else if (bind) {
      inv = A.m4inv(bind);
      at = [bind[12], bind[13], bind[14]];
    } else {
      inv = A.m4id();
      inv[12] = -at[0];
      inv[13] = -at[1];
      inv[14] = -at[2];
    }
    return { name: b.name ?? String(i), parent, at: [at[0], at[1], at[2]], inv, tail: b.tail || b.end };
  });
  //
  let parts = list(c.parts?.length ? c.parts : model?.parts).map((p, i) => ({ ...p, name: p.name ?? `part${i}` }));
  if (!parts.length) parts = [{ name, start: 0, count: I.length, material: c.material }];
  const nT = Math.floor(I.length / 3),
    tPart = new Int32Array(nT).fill(-1);
  let covered = 0;
  parts.forEach((p, i) => {
    if (p.count > 0) {
      const a = Math.floor((p.start || 0) / 3),
        b = Math.min(nT, a + Math.floor(p.count / 3));
      tPart.fill(i, a, b);
      covered += b - a;
    }
  });
  if (covered < nT) {
    const byId = new Map(parts.map((p, i) => [p.id ?? i, i]));
    for (let t = 0; t < nT; t++) if (tPart[t] < 0) tPart[t] = G.partIds ? (byId.get(G.partIds[I[t * 3]]) ?? 0) : 0;
  }
  //
  let K = J && W ? Math.round(J.length / n) : 1;
  if (J && W && (K < 1 || J.length !== n * K || W.length !== n * K))
    throw new Error(
      `character ${name}: joints and weights must hold the same count per vertex (${n} vertices, ${J.length} joints, ${W.length} weights)`,
    );
  const K2 = K > 4 ? 8 : 4,
    JJ = new Uint16Array(n * K2),
    WW = new Float32Array(n * K2);
  if (J && W) {
    const ord = Array.from({ length: K }, (_, i) => i);
    for (let i = 0; i < n; i++) {
      if (K > K2) ord.sort((a, b) => W[i * K + b] - W[i * K + a]);
      let s = 0;
      for (let q = 0; q < Math.min(K, K2); q++) {
        const j = J[i * K + ord[q]],
          w = Math.max(0, W[i * K + ord[q]] || 0);
        if (w > 0 && j >= bones.length)
          throw new Error(`character ${name}: vertex ${i} names bone ${j} of ${bones.length}`);
        JJ[i * K2 + q] = w > 0 ? j : 0;
        WW[i * K2 + q] = w;
        s += w;
      }
      if (s > 0) for (let q = 0; q < K2; q++) WW[i * K2 + q] /= s;
      else WW[i * K2] = 1;
    }
  } else {
    for (let i = 0; i < n; i++) WW[i * K2] = 1;
    for (let t = 0; t < nT; t++) {
      const p = parts[tPart[t]],
        b = p.bone ?? p.group;
      if (b == null) continue;
      const j = typeof b === 'number' ? b : (bIndex.get(b) ?? 0);
      for (let k = 0; k < 3; k++) JJ[I[t * 3 + k] * K2] = j;
    }
  }
  J = JJ;
  W = WW;
  K = K2;
  //
  let owner = new Int32Array(n).fill(-1);
  const extra = [];
  const copies = new Map();
  for (let t = 0; t < nT; t++)
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k],
        p = tPart[t];
      if (owner[v] < 0) owner[v] = p;
      else if (owner[v] !== p) {
        const key = v * 4096 + p;
        let w = copies.get(key);
        if (w === undefined) {
          w = n + extra.length;
          extra.push(v, p);
          copies.set(key, w);
        }
        I[t * 3 + k] = w;
      }
    }
  //
  let from = null;
  if (extra.length) {
    const m = extra.length / 2;
    from = new Int32Array(n + m);
    for (let i = 0; i < n; i++) from[i] = i;
    for (let i = 0; i < I.length; i++) if (I[i] >= n) I[i] = n + (I[i] - n) / 2;
    const o2 = new Int32Array(n + m);
    o2.set(owner);
    for (let i = 0; i < m; i++) {
      from[n + i] = extra[i * 2];
      o2[n + i] = extra[i * 2 + 1];
    }
    owner = o2;
  }
  const grow = (a, k) => {
    if (!a || !from) return a;
    const o = new a.constructor(from.length * k);
    for (let i = 0; i < from.length; i++) for (let q = 0; q < k; q++) o[i * k + q] = a[from[i] * k + q];
    return o;
  };
  const n0 = n;
  if (from) {
    P = grow(P, 3);
    N = grow(N, 3);
    UV = grow(UV, 2);
    AO = grow(AO, 1);
    MK = grow(MK, 1);
    J = grow(J, K);
    W = grow(W, K);
    n = from.length;
  }
  for (let i = 0; i < n; i++) if (owner[i] < 0) owner[i] = 0;
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    if (P[i] < lo[k]) lo[k] = P[i];
    if (P[i] > hi[k]) hi[k] = P[i];
  }
  const size = Math.max(1e-3, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
  //
  const authored = !!N;
  if (N)
    for (let i = 0; i < n * 3; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
      if (l > 1e-9) {
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      } else N[i + 1] = 1;
    }
  const { group, nG } = weld(P, N, n, size * 2e-5, Math.cos(((c.smoothAngle ?? 50) * Math.PI) / 180));
  const GN = faceNormals(P, I, group, nG);
  if (!N) {
    N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const g = group[i] * 3;
      N[i * 3] = GN[g];
      N[i * 3 + 1] = GN[g + 1];
      N[i * 3 + 2] = GN[g + 2];
      if (!GN[g] && !GN[g + 1] && !GN[g + 2]) N[i * 3 + 1] = 1;
    }
  }
  //
  const gStart = new Uint32Array(nG + 1);
  for (let i = 0; i < nT * 3; i++) gStart[group[I[i]] + 1]++;
  for (let g = 0; g < nG; g++) gStart[g + 1] += gStart[g];
  const fill = gStart.slice(0, nG),
    adj = new Uint32Array(nT * 6);
  for (let t = 0; t < nT * 3; t += 3)
    for (let k = 0; k < 3; k++) {
      const o = fill[group[I[t + k]]]++ * 2;
      adj[o] = I[t + ((k + 1) % 3)];
      adj[o + 1] = I[t + ((k + 2) % 3)];
    }
  //
  let TG = null;
  if (c.tangents && c.tangents.length === n0 * 4) TG = grow(f32(c.tangents), 4);
  else if (UV) TG = tangents(P, N, UV, I, n);
  //
  let shapesIn = c.shapes || c.morphs || c.targets || [];
  if (c.correctives) shapesIn = [...list(shapesIn), ...list(c.correctives).map(AD.corrective)];
  if (isObj(shapesIn))
    shapesIn = Object.entries(shapesIn).map(([k, v]) => (isObj(v) ? { name: k, ...v } : { name: k, positions: v }));
  const shapes = shapesIn.map((s, i) => {
    const dense = (d, abs) => {
      if (!d) return null;
      let o;
      if (s.indices) {
        o = new Float32Array(n0 * 3);
        for (let j = 0; j < s.indices.length; j++) for (let q = 0; q < 3; q++) o[s.indices[j] * 3 + q] = d[j * 3 + q];
      } else o = f32(d);
      if (o.length !== n0 * 3)
        throw new Error(`character ${name}: shape ${s.name ?? i} has ${o.length / 3} vertices, expected ${n0}`);
      o = grow(o, 3);
      if (abs) {
        o = Float32Array.from(o);
        for (let j = 0; j < o.length; j++) o[j] -= abs[j];
      }
      return o;
    };
    return {
      name: s.name ?? String(i),
      d: dense(s.positions || s.deltas || s.delta, s.absolute ? P : null),
      dn: dense(s.normals, s.absolute ? N : null),
      drive: s.drive || s.driver || null,
      weight: s.weight || 0,
    };
  });
  //
  const modeOf = (m, dflt) =>
    m === 'skinned' || m === 'skin' || m === false
      ? 0
      : m === 'recompute' || m === 'geometric' || m === true
        ? 2
        : m === 'auto' || m === 'hybrid'
          ? 1
          : dflt;
  const dqOf = (m, dflt) =>
    m === 'dual' || m === 'dq' || m === 'dqs' || m === true
      ? 1
      : m === 'linear' || m === 'lbs' || m === false
        ? 0
        : typeof m === 'number'
          ? m
          : dflt;
  const cache = c.cache || c.baked || null;
  const nMode = modeOf(
    c.normalMode ?? (typeof c.normals === 'string' || typeof c.normals === 'boolean' ? c.normals : undefined),
    cache ? 2 : authored ? 1 : 2,
  );
  const dq = dqOf(c.skinning, 0);
  const outParts = parts.map((p, i) => {
    let spec = p.material ?? p.mat;
    if (spec === undefined)
      spec =
        model || p.fromModel || p.finish != null || p.finishId != null || p.user != null
          ? { ...p, engine: true }
          : p.color || p.rough != null
            ? p
            : (c.material ?? c.mat);
    const tag = p.fxSurface ?? c.fxSurface ?? c.meta?.fxSurface;
    if (spec === undefined && tag) spec = { fxSurface: tag, auto: true };
    const mat = withTag(resolveMaterial(spec), tag);
    return {
      name: p.name,
      src: p,
      spec,
      mat,
      mode: modeOf(p.normalMode, nMode),
      dq: dqOf(p.skinning, dq),
      soft: p.soft ?? c.soft ?? 1,
      uv: !!UV && p.uv !== false,
      index: i,
    };
  });
  //
  const reach = new Float32Array(bones.length);
  for (let i = 0; i < n; i++)
    for (let q = 0; q < K; q++)
      if (W[i * K + q] > 0.05) {
        const b = J[i * K + q],
          a = bones[b].at;
        const d = Math.hypot(P[i * 3] - a[0], P[i * 3 + 1] - a[1], P[i * 3 + 2] - a[2]);
        if (d > reach[b]) reach[b] = d;
      }
  let grow2 = 0;
  for (const s of shapes) {
    let m = 0;
    for (let i = 0; i < s.d.length; i += 3)
      m = Math.max(m, Math.abs(s.d[i]) + Math.abs(s.d[i + 1]) + Math.abs(s.d[i + 2]));
    grow2 = Math.max(grow2, m);
  }
  let C = null;
  if (cache) {
    let F = cache.positions || cache.frames;
    const frames =
      typeof cache.frames === 'number'
        ? cache.frames
        : Array.isArray(F) && typeof F[0] !== 'number'
          ? F.length
          : Math.floor(F.length / (n0 * 3));
    if (typeof F[0] !== 'number') {
      const all = new Float32Array(frames * n0 * 3);
      F.forEach((f, i) => all.set(f, i * n0 * 3));
      F = all;
    }
    C = { fps: cache.fps || 30, frames, loop: !!cache.loop, data: f32(F), start: cache.start || 0 };
  }
  const out = {
    __char: true,
    name,
    src,
    model,
    n,
    n0,
    from,
    P,
    N,
    GN,
    group,
    nG,
    gStart,
    adj,
    UV,
    AO,
    MK,
    TG,
    I,
    J,
    W,
    K,
    owner,
    tPart,
    bones,
    bIndex,
    shapes,
    sIndex: new Map(shapes.map((s, i) => [s.name, i])),
    parts: outParts,
    maps: c.maps || c.textures || {},
    cache: C,
    bounds: { min: lo, max: hi },
    size,
    reach,
    pad: grow2,
    doubleSided: c.doubleSided ?? model?.doubleSided ?? false,
    drivers: c.drivers || c.drive || null,
    solver: c.solver || null,
  };
  MADE.set(key, out);
  return out;
}

//
export function toMatrix(o) {
  if (o == null) return ID;
  if (o.length === 16) return o;
  if (o.length === 3) return A.m4(o);
  if (o.matrix) return toMatrix(o.matrix);
  if (o.face || o.up) return AD.frameOf(o);
  return A.m4(o.position || o.at || [0, 0, 0], o.quat || A.eulerQuat(o.rotation || [0, 0, 0]), o.scale ?? 1);
}
function mulInto(a, ao, b, bo, o, oo) {
  for (let c = 0; c < 16; c += 4) {
    const b0 = b[bo + c],
      b1 = b[bo + c + 1],
      b2 = b[bo + c + 2],
      b3 = b[bo + c + 3];
    for (let r = 0; r < 4; r++)
      o[oo + r + c] = a[ao + r] * b0 + a[ao + 4 + r] * b1 + a[ao + 8 + r] * b2 + a[ao + 12 + r] * b3;
  }
}
const flat = (m, nb) => {
  if (typeof m[0] === 'number') return m;
  const o = new Float32Array(nb * 16);
  for (let i = 0; i < nb; i++) o.set(m[i] || ID, i * 16);
  return o;
};

/*                                                    */
export function skinOf(ch, pose, out) {
  ch = character(ch);
  const S = skinOf0(ch, pose, out);
  if (ch.jointLimit) ch.jointLimit(S);
  return ch.jointHelp ? SOFT.driveHelpers(ch, S) : S;
}
function skinOf0(ch, pose, out) {
  ch = character(ch);
  const B = ch.bones,
    nb = B.length;
  out ||= new Float32Array(nb * 16);
  if (!pose) {
    for (let i = 0; i < nb; i++) out.set(ID, i * 16);
    return out;
  }
  if (ch.solver) {
    const s = AD.solvePose(ch.solver, pose);
    if (s !== undefined) return skinOf0(ch, s, out);
  }
  let skin = ArrayBuffer.isView(pose) || Array.isArray(pose) ? pose : pose.skin || pose.matrices;
  if (!skin) {
    const v = pose.bones;
    if (
      v &&
      (ArrayBuffer.isView(v) ||
        (Array.isArray(v) && v[0]?.length === 16) ||
        (isObj(v) && Object.values(v)[0]?.length === 16))
    )
      skin = v;
    else if (!pose.rot && !pose.joints && !pose.world && !pose.quats && !pose.rotations && !v) {
      const k = Object.keys(pose)[0];
      if (k && ch.bIndex.has(k) && pose[k]?.length === 16) skin = pose;
    }
  }
  if (isObj(skin) || skin instanceof Map) {
    //
    for (let i = 0; i < nb; i++) {
      const m = skin instanceof Map ? skin.get(B[i].name) : skin[B[i].name];
      if (m?.length === 16) for (let k = 0; k < 16; k++) out[i * 16 + k] = m[k];
      else if (B[i].parent >= 0) out.copyWithin(i * 16, B[i].parent * 16, B[i].parent * 16 + 16);
      else out.set(ID, i * 16);
    }
    return out;
  }
  if (skin) {
    const f = flat(skin, nb);
    for (let i = 0; i < nb * 16; i++) out[i] = f[i];
    return out;
  }
  if (pose.world) {
    const w = flat(pose.world, nb);
    for (let i = 0; i < nb; i++) mulInto(w, i * 16, B[i].inv, 0, out, i * 16);
    return out;
  }
  const rot = pose.rot || pose.quats || pose.rotations || pose.joints,
    off = pose.offset || pose.offsets || pose.trans,
    named = isObj(pose.bones) ? pose.bones : isObj(rot) ? rot : null,
    noff = isObj(off) ? off : null;
  const L = new Float32Array(16),
    T = new Float32Array(16);
  for (let i = 0; i < nb; i++) {
    const b = B[i];
    let q = null,
      d = null,
      s = 1;
    if (named) {
      const v = named[b.name];
      if (v != null) {
        if (v.length === 4) q = v;
        else if (v.length === 3) q = A.eulerQuat(v);
        else {
          q =
            v.quat ||
            (v.rot ? (v.rot.length === 4 ? v.rot : A.eulerQuat(v.rot)) : v.rotation ? A.eulerQuat(v.rotation) : null);
          d = v.offset || v.at || null;
          s = v.scale ?? 1;
        }
      }
    } else if (rot)
      q = typeof rot[0] === 'number' ? [rot[i * 4], rot[i * 4 + 1], rot[i * 4 + 2], rot[i * 4 + 3]] : rot[i];
    if (noff) d = noff[b.name] || d;
    else if (off && !named) d = typeof off[0] === 'number' ? [off[i * 3], off[i * 3 + 1], off[i * 3 + 2]] : off[i];
    if (pose.scale && typeof pose.scale !== 'number' && pose.scale.length === nb) s = pose.scale[i];
    if (i === 0 && pose.root?.length === 3 && !d) d = pose.root;
    //
    const a = b.at;
    A.m4([a[0] + (d?.[0] || 0), a[1] + (d?.[1] || 0), a[2] + (d?.[2] || 0)], q || A.QI, s, L);
    for (let r = 0; r < 3; r++) L[12 + r] -= L[r] * a[0] + L[4 + r] * a[1] + L[8 + r] * a[2];
    if (b.parent >= 0) {
      mulInto(out, b.parent * 16, L, 0, T, 0);
      out.set(T, i * 16);
    } else out.set(L, i * 16);
  }
  return out;
}

const boneOf = (ch, b) => (typeof b === 'number' ? b : (ch.bIndex.get(b) ?? -1));
/*                                                                                */
function bendOf(ch, S, i, axis, channel) {
  const o = i * 16,
    p = ch.bones[i].parent;
  let R;
  const m = S.subarray(o, o + 16);
  if (p >= 0) {
    const pm = S.subarray(p * 16, p * 16 + 16);
    R = A.m4mul(A.m4inv(pm), m);
  } else R = m;
  const q = A.m4split(R).quat,
    w = Math.min(1, Math.abs(q[3]));
  if (channel && ch.solver?.angles) {
    try {
      const a = ch.solver.angles(ch.bones[i].name, q)[channel];
      if (a != null) return a;
    } catch {}
  }
  if (!axis) return (2 * Math.acos(w) * 180) / Math.PI;
  const s = (q[3] < 0 ? -1 : 1) * (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]);
  return (2 * Math.atan2(s, w) * 180) / Math.PI;
}
/*                                                                 */
export function shapesOf(ch, pose, S, out) {
  ch = character(ch);
  const n = ch.shapes.length;
  out ||= new Float32Array(n);
  out.fill(0);
  const v = pose && !ArrayBuffer.isView(pose) ? pose.shapes || pose.morphs || pose.morphWeights : null;
  ch.shapes.forEach((s, i) => {
    let w = s.weight;
    if (typeof s.drive === 'function') w = +s.drive(pose, S) || 0;
    else if (s.drive && (s.fold ? SOFT.isFoldDrive(s.drive) : SOFT.isDrive(s.drive)))
      w = SOFT.driveWeight(ch, S, s.drive);
    else if (s.drive) {
      const d = s.drive,
        b = boneOf(ch, d.bone ?? d.joint);
      if (b >= 0) {
        const ang = bendOf(ch, S, b, d.axis ? A.norm(d.axis) : null, d.channel),
          f = d.from ?? 0,
          t = d.to ?? 90;
        let u = Math.min(1, Math.max(0, (ang - f) / (t - f || 1)));
        if (d.smooth !== false) u = u * u * (3 - 2 * u);
        w = u * (d.gain ?? 1);
      }
    }
    if (v) {
      const x = isObj(v) ? v[s.name] : v[i];
      if (x != null) w = x;
    }
    out[i] = w;
  });
  if (ch.drivers) {
    const r = ch.drivers(S, pose, (b, axis) => bendOf(ch, S, boneOf(ch, b), axis));
    if (r)
      for (const k in r) {
        const i = ch.sIndex.get(k);
        if (i !== undefined) out[i] = r[k];
      }
  }
  return out;
}

/*                                                                                                                */
export function posedPositions(ch, pose) {
  ch = character(ch);
  const S = skinOf(ch, pose),
    sw = shapesOf(ch, pose, S),
    o = new Float32Array(ch.n0 * 3),
    K = ch.K;
  let P = ch.P,
    ns = sw.length;
  if (ch.folds) {
    //
    ns = ch.folds.first;
    P = ch.P.slice(0, ch.n0 * 3);
    for (let k = ns; k < sw.length; k++) {
      const w = sw[k];
      if (!w) continue;
      const { d, idx } = ch.shapes[k];
      for (let j = 0; j < idx.length; j++) {
        const v = idx[j] * 3;
        if (v < P.length) {
          P[v] += d[v] * w;
          P[v + 1] += d[v + 1] * w;
          P[v + 2] += d[v + 2] * w;
        }
      }
    }
  }
  for (let i = 0; i < ch.n0; i++) {
    let x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    for (let k = 0; k < ns; k++) {
      const w = sw[k],
        d = ch.shapes[k].d;
      if (w) {
        x += d[i * 3] * w;
        y += d[i * 3 + 1] * w;
        z += d[i * 3 + 2] * w;
      }
    }
    for (let q = 0; q < K; q++) {
      const w = ch.W[i * K + q];
      if (!w) continue;
      const m = ch.J[i * K + q] * 16;
      for (let r = 0; r < 3; r++)
        o[i * 3 + r] += w * (S[m + r] * x + S[m + 4 + r] * y + S[m + 8 + r] * z + S[m + 12 + r]);
    }
  }
  return o;
}

//
/* 
                           
                                                                                               
                                                                                
                                                                                                              
 */
const WITH = new WeakMap();
function withSkeleton(ch, sk, k = 'skeleton') {
  let m = WITH.get(ch);
  if (!m) WITH.set(ch, (m = new Map()));
  if (!m.has(sk)) m.set(sk, Array.isArray(ch) ? { meshes: ch, [k]: sk } : { ...ch, [k]: sk });
  return m.get(sk);
}
export function instance(ch, o = {}) {
  if (
    isObj(ch) &&
    !ch.positions &&
    !ch.mesh &&
    !ch.meshes &&
    !ch.pieces &&
    !ch.__char &&
    !AD.isTube(ch) &&
    (ch.character || ch.char || ch.data || ch.model)
  ) {
    o = ch;
    ch = o.character || o.char || o.data || o.model;
  }
  if (o.__inst) return o;
  let def = o.deform,
    third = null;
  if (AD.isTube(ch)) {
    const T = AD.tubeOf(ch);
    o = { id: ch.id, castShadow: ch.castShadow, shadow: ch.shadow, ...o, at: undefined, pose: T.pose };
    ch = T.data;
  } else if (isObj(ch) && !ch.__char) {
    if (o.skeleton && !ch.skeleton) ch = withSkeleton(ch, o.skeleton);
    else if (Array.isArray(ch) && o.bones) ch = withSkeleton(ch, o.bones, 'bones');
    //
    if (!o.pose && !def && !o.animate && !o.motion && !o.sample) {
      if (typeof ch.bones === 'function') o = { ...o, pose: ch.bones };
      else if (typeof (ch.pose || ch.update) === 'function') {
        def = ch.pose || ch.update;
        third = true;
      }
      if (o.at == null && o.matrix == null && ch.matrix) o = { ...o, matrix: ch.matrix };
      if (o.id == null && ch.id) o = { ...o, id: ch.id };
      if (o.castShadow == null && ch.castShadow === false) o = { ...o, castShadow: false };
    }
  }
  const C0 = character(ch);
  const C = SOFT.withSoft(C0, o, REG.config, () => {
    //
    const f =
        [o.pose, o.animate, o.motion, o.sample, o.bones].find((f) => typeof f === 'function') ||
        (typeof o.pose?.at === 'function' ? (t) => o.pose.at(t) : null),
      D = o.duration || 5,
      r = [];
    for (let i = 0; i < (f ? 12 : 1); i++)
      try {
        const p = f ? f((i * D) / 11, i / 11) : o.pose;
        if (p && !p.positions) r.push(skinOf0(C0, p));
      } catch {}
    return r;
  });
  const where =
    o.at ??
    o.matrix ??
    o.place ??
    o.move ??
    (o.position || o.rotation || o.quat || o.scale != null
      ? { position: o.position, rotation: o.rotation, quat: o.quat, scale: o.scale }
      : null);
  const fixed = typeof where === 'function' ? null : Float32Array.from(toMatrix(where));
  let poseFn =
    [o.pose, o.animate, o.motion, o.sample, o.bones].find((f) => typeof f === 'function') ||
    (typeof o.pose?.sample === 'function'
      ? (t) => o.pose.sample(t)
      : typeof o.pose?.at === 'function'
        ? (t) => o.pose.at(t)
        : null);
  const still = poseFn ? null : o.pose || {};
  //
  if (def) {
    const rest = C.P.slice(0, C.n0 * 3),
      nrm = C.N.slice(0, C.n0 * 3);
    poseFn = (t, u, f) => {
      const out = rest.slice(),
        r = def(t, out, third ? nrm : rest, u, f);
      if (r === false || r === null) return null;
      const q = { ...(isObj(r) ? r : {}), positions: ArrayBuffer.isView(r) ? r : r?.positions || out };
      if (!q.matrix && (q.position || q.pos)) q.matrix = A.m4(q.position || q.pos, q.quat || A.QI, q.scale ?? 1);
      return q;
    };
  }
  const I = {
    __inst: true,
    id: o.id || C.name,
    ch: C,
    o,
    frame: null,
    duration: o.duration || 5,
    shots: o.shots || null,
    host: null,
    cache: new Map(),
  };
  const shift = o.offset || o.timeOffset || 0,
    speed = o.speed ?? 1;
  /*                                                       */
  I.at = (t, f) => {
    const hit = I.cache.get(t);
    if (hit !== undefined) return hit;
    const u = t / I.duration,
      tt = t * speed + shift;
    let st = null;
    if (!o.visible || o.visible(t, u)) {
      let m = fixed;
      if (!fixed) {
        const w = where(t, u, f);
        m = w == null || w === false ? null : toMatrix(w);
      }
      let p = m && (poseFn ? poseFn(tt, u, f) : still);
      if (m && p && C.solver && !p.positions) {
        const s = AD.solvePose(C.solver, p);
        if (s !== undefined) p = s;
      }
      if (m && p != null && p !== false && p.visible !== false) {
        const pm =
          p.matrix?.length === 16
            ? p.matrix
            : p.root?.length === 16
              ? p.root
              : isObj(p.root)
                ? toMatrix(p.root)
                : p.at?.length === 16 || p.at?.length === 3
                  ? p.at
                  : null;
        if (pm) m = A.m4mul(m, pm);
        const S = C.cache || p.positions ? null : skinOf(C, p);
        st = {
          m: Float32Array.from(m),
          S,
          w: S ? shapesOf(C, p, S) : null,
          t: p.time ?? tt,
          pose: p,
          P: p.positions ? Float32Array.from(p.positions) : null,
          contacts:
            p.contacts ||
            (C.softPress && o.contacts
              ? typeof o.contacts === 'function'
                ? o.contacts(tt, u, f)
                : o.contacts
              : null) ||
            null,
          emit: p.emit ?? o.emit ?? 1,
        };
        if (I.host) {
          const h = I.host(t, f);
          if (!h) st = null;
          else st.m = A.m4mul(h, st.m);
        }
      }
    }
    if (I.cache.size > 6) I.cache.delete(I.cache.keys().next().value);
    I.cache.set(t, st);
    return st;
  };
  /*                                                                                           */
  I.bone = (b, t = 0) => {
    const st = I.at(t),
      i = boneOf(C, b);
    if (!st || i < 0) return null;
    if (!st.S) return st.m;
    const a = C.bones[i].at;
    return A.m4mul(st.m, A.m4mul(st.S.subarray(i * 16, i * 16 + 16), A.m4(a)));
  };
  /*                                                                     */
  I.point = (b, p, t = 0) => {
    const st = I.at(t),
      i = boneOf(C, b);
    if (!st || i < 0) return null;
    return A.m4p(st.m, st.S ? A.m4p(st.S.subarray(i * 16, i * 16 + 16), p) : p);
  };
  /*                                                                      */
  I.sphere = (t = 0) => {
    const st = I.at(t);
    return st && sphereOf(C, st);
  };
  return I;
}

//
function boneBoxes(C) {
  if (C.boneBoxes && C.boneBoxes.W === C.W) return C.boneBoxes;
  const nb = C.bones.length,
    B = new Float32Array(nb * 6),
    G = new Float32Array(nb),
    { P, J, W, K, n } = C;
  for (let b = 0; b < nb; b++) B.set([1e30, 1e30, 1e30, -1e30, -1e30, -1e30], b * 6);
  for (let i = 0; i < n; i++)
    for (let q = 0; q < K; q++) {
      if (!(W[i * K + q] > 0)) continue;
      const o = J[i * K + q] * 6;
      for (let k = 0; k < 3; k++) {
        const v = P[i * 3 + k];
        if (v < B[o + k]) B[o + k] = v;
        if (v > B[o + 3 + k]) B[o + 3 + k] = v;
      }
    }
  const grow = (i, d) => {
    const g = Math.hypot(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]);
    if (!(g > 0)) return;
    for (let q = 0; q < K; q++) if (W[i * K + q] > 0 && g > G[J[i * K + q]]) G[J[i * K + q]] = g;
  };
  for (const s of C.shapes) {
    if (s.idx) for (const i of s.idx) grow(i, s.d);
    else for (let i = 0; i < n; i++) if (s.d[i * 3] || s.d[i * 3 + 1] || s.d[i * 3 + 2]) grow(i, s.d);
  }
  const margin = (C.size || 2) * 0.01 + (C.softPress ? (C.size || 2) * 0.1 : 0),
    used = [];
  for (let b = 0; b < nb; b++) if (B[b * 6] <= B[b * 6 + 3]) used.push(b);
  const L = new Float32Array(used.length * 7);
  used.forEach((b, j) => {
    const g = G[b] + margin;
    L[j * 7] = b * 16;
    for (let k = 0; k < 3; k++) {
      L[j * 7 + 1 + k] = (B[b * 6 + k] + B[b * 6 + 3 + k]) / 2;
      L[j * 7 + 4 + k] = (B[b * 6 + 3 + k] - B[b * 6 + k]) / 2 + g;
    }
  });
  return (C.boneBoxes = { W, L });
}
export function boxOf(C, st) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  const add = (x, y, z, r) => {
    if (x - r < lo[0]) lo[0] = x - r;
    if (y - r < lo[1]) lo[1] = y - r;
    if (z - r < lo[2]) lo[2] = z - r;
    if (x + r > hi[0]) hi[0] = x + r;
    if (y + r > hi[1]) hi[1] = y + r;
    if (z + r > hi[2]) hi[2] = z + r;
  };
  if (st.S) {
    const L = boneBoxes(C).L,
      S = st.S;
    for (let j = 0; j < L.length; j += 7) {
      const m = L[j],
        x = L[j + 1],
        y = L[j + 2],
        z = L[j + 3],
        ex = L[j + 4],
        ey = L[j + 5],
        ez = L[j + 6];
      for (let k = 0; k < 3; k++) {
        const a = S[m + k],
          b = S[m + 4 + k],
          c = S[m + 8 + k],
          v = a * x + b * y + c * z + S[m + 12 + k],
          r = Math.abs(a) * ex + Math.abs(b) * ey + Math.abs(c) * ez;
        if (v - r < lo[k]) lo[k] = v - r;
        if (v + r > hi[k]) hi[k] = v + r;
      }
    }
  } else {
    let P = st.P,
      off = 0;
    if (!P) {
      const k = cacheAt(C.cache, st.t);
      P = C.cache.data;
      off = k[0] * C.n0 * 3;
    }
    const step = Math.max(1, Math.floor(C.n0 / 2000));
    for (let i = 0; i < C.n0; i += step) add(P[off + i * 3], P[off + i * 3 + 1], P[off + i * 3 + 2], C.size * 0.03);
  }
  if (lo[0] > hi[0]) return { min: C.bounds.min, max: C.bounds.max };
  return { min: lo, max: hi };
}
/*                                                                                    */
export function boxIn(C, st, M) {
  const L = st.S && boneBoxes(C).L;
  if (!L || !L.length) {
    const b = st.box || boxOf(C, st),
      min = [1e30, 1e30, 1e30],
      max = [-1e30, -1e30, -1e30];
    for (let i = 0; i < 8; i++) {
      const p = A.m4p(
        M,
        [0, 1, 2].map((k) => b[(i >> k) & 1 ? 'max' : 'min'][k]),
      );
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k]);
        max[k] = Math.max(max[k], p[k]);
      }
    }
    return { min, max };
  }
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30],
    S = st.S;
  for (let j = 0; j < L.length; j += 7) {
    const m = L[j],
      x = L[j + 1],
      y = L[j + 2],
      z = L[j + 3],
      ex = L[j + 4],
      ey = L[j + 5],
      ez = L[j + 6];
    for (let k = 0; k < 3; k++) {
      const p = M[k],
        q = M[4 + k],
        s = M[8 + k];
      const a = p * S[m] + q * S[m + 1] + s * S[m + 2],
        b = p * S[m + 4] + q * S[m + 5] + s * S[m + 6],
        c = p * S[m + 8] + q * S[m + 9] + s * S[m + 10];
      const v = a * x + b * y + c * z + p * S[m + 12] + q * S[m + 13] + s * S[m + 14] + M[12 + k],
        r = Math.abs(a) * ex + Math.abs(b) * ey + Math.abs(c) * ez;
      if (v - r < lo[k]) lo[k] = v - r;
      if (v + r > hi[k]) hi[k] = v + r;
    }
  }
  return { min: lo, max: hi };
}
export function sphereOf(C, st) {
  const b = boxOf(C, st),
    c = A.mix(b.min, b.max, 0.5),
    m = st.m,
    s = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
  return [...A.m4p(m, c), (Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2) * s + 0.02];
}
export function cacheAt(K, t) {
  let f = (t - K.start) * K.fps;
  const n = K.frames;
  if (n < 2) return [0, 0, 0];
  if (K.loop) {
    f = ((f % n) + n) % n;
    const a = Math.floor(f);
    return [a, (a + 1) % n, f - a];
  }
  f = Math.min(n - 1, Math.max(0, f));
  const a = Math.min(n - 2, Math.floor(f));
  return [a, a + 1, f - a];
}

/* 
                                                                                                                 
                                                                                                                  
                                                                                       
 */
export function addCharacter(target, a, b, c) {
  if (typeof a === 'string') {
    c = { ...(c || {}), id: a };
    a = b;
    b = c;
  }
  const I = instance(a, b || {});
  if (target?._charAdd) return target._charAdd(I);
  if (target?.scene && target.shot?.id != null) {
    //
    I.shots ||= [target.shot.id];
    I.duration = target.shot.duration || I.duration;
    I.shift = REG.creating?.id === target.shot.id ? REG.creating.from : 0;
    if (I.o.parent != null && !I.host) {
      const sc = target.scene,
        id = I.o.parent;
      I.host = (t, f) =>
        f
          ? sc.visibleAt(id, f)
            ? sc.poseAt(id, f, I.o.joint)
            : null
          : sc.poseAt(id, target.shot.start + t, I.o.joint);
    }
    REG.pending.push(I);
    return I;
  }
  if (
    target &&
    typeof target.shot === 'string' &&
    (target.frame || target.engine || target.loadBin) &&
    !target.instances &&
    !target.models
  ) {
    //
    I.shots ||= [target.shot];
    I.duration = target.duration || I.duration;
    I.frame = target.frame?.matrix || target.engine?.yard?.matrix || null;
    (REG.early ||= []).push(I);
    return I;
  }
  if (target?.works?.frame?.matrix) I.frame = target.works.frame.matrix;
  if (target && typeof target === 'object') {
    target.characters = [...list(target.characters), I];
    return I;
  }
  throw new Error('addCharacter: pass the stage context, a shot package or the createMovers argument');
}
export const asInstance = (x) => (x?.__inst ? x : instance(x));

const LOADED = new Map();
/*                                                                                             */
export function loadCharacter(url) {
  const k = String(url);
  if (!LOADED.has(k))
    LOADED.set(
      k,
      A.loadBin(url).then((b) => character(unpackCharacter(b))),
    );
  return LOADED.get(k);
}
/*                                                                                                                                                     */
export function bakeCache(data, fn, { duration = 5, fps = 30, start = 0, loop = false } = {}) {
  const rest = f32((data.mesh || data).positions),
    n = rest.length,
    frames = Math.max(2, Math.round(duration * fps) + (loop ? 0 : 1)),
    out = new Float32Array(frames * n),
    tmp = new Float32Array(n);
  for (let i = 0; i < frames; i++) {
    tmp.set(rest);
    const r = fn(start + i / fps, tmp, rest);
    out.set(ArrayBuffer.isView(r) ? r : tmp, i * n);
  }
  return { fps, frames, positions: out, start, loop };
}
/*                                                                                                         */
export function adoptWorks(d, model, id, frame, duration) {
  try {
    const r = AD.fromWorks(d, model, knowsMaterial);
    if (!r) return false;
    const I = instance(r.data, { ...r.o, id, pose: r.pose, ...(SOFT.wants(r.o, REG.config) ? { duration } : {}) });
    I.duration = duration;
    I.frame = frame;
    I.adopted = id;
    for (const u of [0, 0.5, 1]) I.at(u * duration);
    I.cache.clear();
    (REG.early ||= []).push(I);
    return true;
  } catch (e) {
    console.warn(`characters: ${id} stays on the CPU: ${e.message}`);
    return false;
  }
}
