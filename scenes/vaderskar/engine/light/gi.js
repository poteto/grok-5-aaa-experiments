import { LO } from './light.js';
import { NP, NPY, BMAX, HMAX } from './pt-kernels.js';
import { MMAX, BW, BD, BT } from './sc-kernels.js';
import { PCFG, MIX, compilePT, bakePT } from './pt-bake.js';
import { shEval } from './gi-fit.js';
import { classOf } from './contact-tags.js';

const prm = (value, min, max, label) => ({ value, min, max, label });
export const GI_PARAMS = {
  'light.gi': prm(1, 0, 1, 'Path-traced indirect light'),
  'light.giGain': prm(1, 0, 4, 'Indirect light'),
  'light.ptForm': prm(1, 0, 3, 'Response of relief to light direction'),
  'light.ptOffset': prm(0.7, 0, 3, 'Lookup offset in probes'),
  'light.ptView': prm(0, 0, 3, 'Indirect only'),
  'light.giSpec': prm(1, 0, 1, 'Occluded reflections'),
  'light.ptAO': prm(0.5, 0, 1, 'Share of broad material occlusion kept'),
  'light.ptAOG': prm(0.6, 0, 1, 'Share of material occlusion kept on the ground'),
  'light.ptAOE': prm(0.8, 0, 3, 'Material occlusion restored in enclosed places'),
  'light.giNear': prm(1, 0, 2, 'Fine traced light on surfaces'),
  'light.giNearSun': prm(1, 0, 1.5, 'Contact shade in sunlight'),
  'light.giSward': prm(1.0, 0, 1.5, 'Fine traced light inside sward'),
  'light.giRoot': prm(0.6, 0, 1.5, 'Contact shade at the foot of plants'),
  'light.giRootH': prm(0.6, 0.1, 3, 'Height over which it fades'),
};

const F = (x) => (+x).toFixed(6);
const AW = BW * BT,
  AD = BD * BT;
export const GI_WGSL = /* wgsl */ `
const vk_GIK = 0;
struct vk_GI { s: vec4f, d: vec4f, m: vec4f };
fn vk_giDec(v: vec4f) -> vec4f { return v * v * ${F(BMAX)}; }
fn vk_giFind(p: vec3f) -> i32 {
  let cnt = i32(vk_L.gi[0].z);
  for (var i = 0; i < cnt; i++) {
    let A = vk_L.gi3[i * 2]; let c = (p.xz - A.xz) * A.w;
    if (all(c > vec2f(0.0)) && all(c < vec2f(1.0))) { return i; }
  }
  return -1;
}
fn vk_giLoad(i: i32, p: vec3f, n: vec3f) -> vk_GI {
  var G: vk_GI; G.m = vec4f(1.0);
  if (i < 0) { G.s = vec4f(vk_L.gi[4].rgb, vk_L.gi[4].w); G.d = vec4f(0.0, 0.0, 1.0, 1.0); return G; }
  let A = vk_L.gi3[i * 2]; let B = vk_L.gi3[i * 2 + 1];
  let w = p + n * vec3f(B.w, B.w * vk_L.gi3[16 + i].x, B.w);
  let c = (w - A.xyz) * vec3f(A.w, B.x, A.w);
  let t = clamp(c * vec3f(${NP}.0, ${NPY}.0, ${NP}.0), vec3f(0.5), vec3f(${NP}.0, ${NPY}.0, ${NP}.0) - 0.5);
  let q = vec3f((t.xz + B.yz) * vk_L.gi[0].xy, t.y * ${F(1 / NPY)});
  G.s = vk_giDec(textureSampleLevel(vk_tGI0, sLinear, q, 0.0));
  let d = textureSampleLevel(vk_tGI1, sLinear, q, 0.0);
  G.d = vec4f((d.xy * 2.0 - 1.0) * ${F(HMAX)}, d.zw);
  return G;
}
fn vk_giLean(G: vk_GI) -> vec3f { return max(G.s.rgb - vk_L.gi2[3].rgb * G.d.w, G.s.rgb * 0.3); }
fn vk_giDir(G: vk_GI, n: vec3f) -> vec3f {
  let S = G.s.rgb; let wy = n.y * n.y; let D = vk_giLean(G);
  let side = max(S * (1.0 - wy) + D * dot(G.d.xy, n.xz * abs(n.xz)), vec3f(0.0));
  var v = S * vk_L.gi[5].rgb;
  if (n.y > 0.0) { v = mix(D / max(vkLuma(D), 1e-4), vk_L.gi[2].rgb, G.d.z) * G.s.w; }
  return side + v * wy;
}
fn vk_giMod(v: vec4f, k: f32) -> vec4f { return vec4f(max(mix(vec3f(1.0), v.rgb * v.rgb * ${F(MMAX)}, k), vec3f(0.0)), v.a); }
fn vk_giGround(i: i32, p: vec3f, k: f32) -> vec4f {
  let L = vk_L.gi3[16 + i];
  if (L.y < 0.0 || k <= 0.0) { return vec4f(1.0); }
  let A = vk_L.gi3[i * 2];
  return vk_giMod(textureSampleLevel(vk_tGI3, sLinear, (p.xz - A.xz) * A.w, i32(L.y), 0.0), k);
}
fn vk_giWall(G: vk_GI, i: i32, p: vec3f, n: vec3f, k: f32) -> vec4f {
  let L = vk_L.gi3[16 + i];
  let side = 1.0 - smoothstep(0.5, 0.9, n.y);
  if (L.z <= 0.0 || k <= 0.0 || side <= 0.0) { return vec4f(1.0); }
  let A = vk_L.gi3[i * 2]; let B = vk_L.gi3[i * 2 + 1];
  let g = (p + n * L.z - A.xyz) * vec3f(A.w, B.x, A.w) * vec3f(${NP * 2}.0, ${NPY * 2}.0, ${NP * 2}.0) - 0.5;
  if (any(g < vec3f(0.0)) || any(g >= vec3f(${NP * 2 - 1}.0, ${NPY * 2 - 1}.0, ${NP * 2 - 1}.0))) { return vec4f(1.0); }
  let b = floor(g * 0.25);
  let e = textureLoad(vk_tGI2, vec3i(vec2i(b.xz) + vec2i(B.yz * 0.5), i32(b.y)), 0).xy;
  let id = i32(e.x * 255.0 + 0.5) + i32(e.y * 255.0 + 0.5) * 256 - 1;
  if (id < 0) { return vec4f(1.0); }
  let t = vec3f(f32(id % ${BW}), f32((id / ${BW}) % ${BW}), f32(id / ${BW * BW})) * ${BT}.0;
  let uvw = (t + (g - b * 4.0) + 0.5) / vec3f(${AW}.0, ${AW}.0, ${AD * 2}.0);
  let V = textureSampleLevel(vk_tAux1, sLinear, uvw, 0.0);
  let nb = textureSampleLevel(vk_tAux1, sLinear, uvw + vec3f(0.0, 0.0, 0.5), 0.0).rgb;
  let w = max(vec4f(n.x, -n.x, n.z, -n.z), vec4f(0.0)) + 0.05;
  let vis = dot(V, w) / dot(w, vec4f(1.0));
  let K = vk_L.gi[7];
  let held = mix(1.0, saturate(G.d.w / 0.9), K.y);
  let m = clamp(pow(max(vis / held, 0.05), K.x), 0.3, 1.15);
  let base = max(G.s.rgb, vec3f(0.03));
  let r = min(vec3f(m) + nb * nb * 2.0 * K.z / base, vec3f(1.8));
  return vec4f(max(mix(vec3f(1.0), r, k * side), vec3f(0.0)), 1.0);
}
fn vk_giCol(i: i32, p: vec3f) -> vec4f {
  let A = vk_L.gi3[i * 2]; let B = vk_L.gi3[i * 2 + 1];
  let t = clamp((p.xz - A.xz) * A.w * ${NP}.0, vec2f(0.5), vec2f(${NP}.0 - 0.5));
  return textureSampleLevel(vk_tGround, sLinear, (t + B.yz) * vk_L.gi[0].xy, 0.0);
}
fn vk_giRoot(p: vec3f) -> vec4f {
  let K = vk_L.gi2[2];
  if (K.x <= 0.0) { return vec4f(1.0); }
  let i = vk_giFind(p);
  if (i < 0) { return vec4f(1.0); }
  let A = vk_L.gi3[i * 2]; let B = vk_L.gi3[i * 2 + 1];
  let h = (p.y - A.y) * B.x - vk_giCol(i, p).a;
  let w = 1.0 - smoothstep(0.0, K.y, h / B.x);
  if (w <= 0.0) { return vec4f(1.0); }
  let m = vk_giGround(i, p, K.x * w);
  return vec4f(m.rgb, mix(1.0, m.a, w * min(K.x, 1.0)));
}
fn vk_giField(i: i32, p: vec3f, n: vec3f) -> vk_GI {
  var G = vk_giLoad(i, p, n);
  let cnt = i32(vk_L.gi[0].z);
  if (i >= 0 && i + 1 < cnt) {
    let A = vk_L.gi3[i * 2]; let c = (p.xz - A.xz) * A.w; let m = min(c, 1.0 - c); let e = min(m.x, m.y) * 12.0;
    if (e < 1.0) {
      var j = i + 1;
      for (; j < cnt - 1; j++) {
        let B = vk_L.gi3[j * 2]; let q = (p.xz - B.xz) * B.w; if (all(q > vec2f(0.05)) && all(q < vec2f(0.95))) { break; }
      }
      let H = vk_giLoad(j, p, n);
      G.s = mix(H.s, G.s, e); G.d = mix(H.d, G.d, e);
    }
  }
  return G;
}
fn vk_giFetch(p: vec3f, n: vec3f) -> vk_GI {
  let i = vk_giFind(p);
  var G = vk_giField(i, p, n);
  if (i >= 0) {
    if (vk_GIK == 1) { G.m = vk_giGround(i, p, vk_L.gi[1].x); }
    if (vk_GIK == 2) { G.m = vk_giWall(G, i, p, n, vk_L.gi[1].x); }
  }
  return G;
}
fn vk_giVis(G: vk_GI, n: vec3f) -> f32 { return G.d.w; }
fn vk_giEval(G: vk_GI, n: vec3f) -> vec3f { return vk_giDir(G, n) * G.m.rgb; }
fn vk_giBack(G: vk_GI, n: vec3f) -> vec3f { return vk_giDir(G, n); }
fn vk_giLeaf(p: vec3f, n: vec3f) -> vec4f {
  let G = vk_giField(vk_giFind(p), p, n);
  return vec4f(vk_giDir(G, n) * vk_L.gi[1].w, G.d.w);
}
fn vk_giSward(p: vec3f, sv: f32) -> vec3f {
  let i = vk_giFind(p);
  if (i < 0) { return vk_L.gi[2].rgb * vk_L.gi[4].w * vk_L.gi[1].w; }
  let r = vk_giCol(i, p);
  var c = r.rgb * r.rgb * ${F(BMAX)};
  c *= mix(vec3f(1.0), vk_L.gi[3].rgb, select(vk_L.gi[3].w, saturate(sv), sv < 1.5));
  return c * vk_giGround(i, p, vk_L.gi[1].z).rgb * vk_L.gi[1].w;
}
fn vk_giSwardSun(p: vec3f) -> f32 {
  let k = vk_L.gi[1].y * min(vk_L.gi[1].z, 1.0); let e = vk_L.gi2[3].w;
  if (k <= 0.0) { return e; }
  let i = vk_giFind(p);
  if (i < 0) { return e; }
  return e * saturate(mix(1.0, vk_giGround(i, p, 1.0).a, k));
}
fn vk_giSpec(G: vk_GI, p: vec3f, r: vec3f, roughness: f32) -> vec3f {
  let env = envRadiance(r, roughness);
  let vis = saturate((G.d.w - 0.15) / 0.85) * smoothstep(-0.1, 0.1, r.y);
  return mix(env, mix(vk_giEval(G, r), env * vk_L.gi2[0].rgb, vis), vk_L.gi2[0].w);
}
`;

export function cacheKind(E, o) {
  const label = String(o.label || ''),
    cut = label.indexOf('/');
  if (cut < 0 || o.shim || (o.pass || 'opaque') !== 'opaque') return 0;
  const part = (E.parts || []).find((p) => p.name === label.slice(0, cut));
  if (!part) return 0;
  const name = label.slice(cut + 1);
  if (/^interior|islet|flag|glass$/.test(label)) return 0;
  if (part.slot === 'terrain' || part.name === 'set-lod' || part.name === 'set-ground')
    return /tree/.test(name) ? 0 : /tuft|plant/.test(name) ? 3 : 1;
  const k = classOf(/^set-/.test(part.name) ? part.name : part.slot || part.name, name, !!o.shadow);
  return k === 1 ? 1 : k === 4 ? 2 : k === 2 || k === 3 ? 3 : 0;
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const norm = (c) => {
  const l = lum(c) || 1;
  return c.map((v) => v / l);
};

export async function installGI(E) {
  const opt = E.host.options?.gi;
  if (opt === false || opt === 0 || opt === 'off') return;
  const cfg = { ...PCFG, ...(E.look?.pt || {}), ...(opt && typeof opt === 'object' ? opt : {}) };
  cfg.mix = { ...MIX, ...(cfg.mix || {}) };
  E.giKind = (o) => {
    const k = cacheKind(E, o);
    return k === 2 && /\/village-chapel$/.test(String(o.label)) ? 4 : k;
  };
  const kernels = compilePT(E);
  kernels.catch(() => {});
  let B = null;
  const state = (E.light.gi = { stats: null, baker: null, cfg });
  const bind = () => {
    Object.assign(E.light.textures, B.textures);
    E.rebind();
  };
  const bake = async () => {
    try {
      B = await bakePT(E, cfg, await kernels);
      state.stats = B.stats;
      state.baker = B;
      E.giStats = B.stats;
      bind();
    } catch (e) {
      B = null;
      state.error = String(e?.stack || e);
      E.giStats = { error: state.error };
      E.host.warn?.('gi bake failed: ' + (e?.message || e));
      console.warn('gi bake failed', e?.stack || e);
    }
  };
  bake.label = 'gi.bake';
  state.rebake = async (over = {}) => {
    const m = { ...cfg.mix, ...(over.mix || {}) };
    Object.assign(cfg, over, { mix: m });
    const old = B;
    if (B) {
      for (const k in B.textures) delete E.light.textures[k];
      E.rebind();
    }
    B = await bakePT(E, cfg, await kernels);
    state.stats = B.stats;
    state.baker = B;
    E.giStats = B.stats;
    bind();
    old?.dispose();
    return B.stats;
  };
  state.remix = (over = {}) => {
    Object.assign(cfg.mix, over);
    B?.remix?.(cfg.mix);
    return cfg.mix;
  };
  E.lateInit.push(bake);
  const u = new Float32Array(128),
    u0 = new Float32Array(32);
  E.light.onUpdate((U, P) => {
    const g = (k) => P[k] ?? GI_PARAMS[k].value;
    const gain = Math.max(P['light.ambient'] ?? 1, 0.05),
      sat = P['light.ambientSat'] ?? 0.5;
    const up = shEval(E.light.sky.sh, [0, 1, 0], sat),
      view = g('light.ptView');
    const on = B && g('light.gi') > 0.5;
    u.fill(0);
    u0.fill(0);
    const M = cfg.mix;
    if (on) {
      const cam = E.F?.camPos || E.F?.cam?.position;
      let order = B.regs;
      if (cam) {
        const j = B.regs.findIndex(
          (R) => R.fine && Math.abs(cam[0] - R.cx) < R.size * 0.75 && Math.abs(cam[2] - R.cz) < R.size * 0.75,
        );
        if (j > 0) order = [B.regs[j], ...B.regs.filter((_, i) => i !== j)];
      }
      order.forEach((R, i) => {
        const pc = R.size / NP,
          off = Math.min(pc * g('light.ptOffset'), 2.5);
        u.set([R.x0, R.y0, R.z0, 1 / R.size, 1 / R.h, R.ax, R.ay, off], i * 8);
        u.set([Math.min(1.5, R.h / NPY / pc), R.layer ?? -1, R.walls ? R.vx * (M.wOff ?? 1.0) : 0, 0], (16 + i) * 4);
      });
      u0.set([1 / B.AW, 1 / B.AH, B.regs.length, g('light.ptForm')], 0);
    }
    const k = g('light.giGain') * (view > 0 ? 3 : 1);
    u0.set([g('light.giNear'), g('light.giNearSun'), g('light.giSward'), k], 4);
    const ref = B ? B.sunC : E.light.sky.sunColor;
    const sky = B ? B.skyTop : up.map((v) => v * gain * 0.7);
    u0.set([...norm(sky), 0], 8);
    u0.set([...(M.lit || [1, 1, 1]), M.litFar ?? 0.8], 12);
    u0.set([...ref.map((v, i) => v * 0.08 + sky[i] * 0.5), lum(sky)], 16);
    u0.set([...(M.down || [1.5, 1.5, 1.1]), 0], 20);
    u0.set([0, 0, g('light.ptAO'), g('light.ptAOG')], 24);
    u0.set([M.wK ?? 1, M.wHeld ?? 0.5, M.wB ?? 0.3, 0], 28);
    U.set([0, 0, g('light.ptAOE'), 0.8], LO.gi2 + 4);
    U.set(on ? [g('light.giRoot'), g('light.giRootH'), 0, 0] : [0, 1, 0, 0], LO.gi2 + 8);
    U.set(on ? [...B.even, M.swSun ?? 1] : [0, 0, 0, 1], LO.gi2 + 12);
    const specK = norm(B ? B.skySide : up).map((v) => v * 0.8);
    U.set([...specK, g('light.giSpec')], LO.gi2);
    U[LO.misc2 + 3] = on ? 1 : 0;
    if (view > 0) E.light.sunColor = [0, 0, 0];
    U.set(u0, LO.gi);
    U.set(u, LO.gi3);
  });
  E.modules.push({
    terrainChanged() {
      if (B) bind();
    },
    dispose() {
      B?.dispose();
      B = null;
    },
  });
}
