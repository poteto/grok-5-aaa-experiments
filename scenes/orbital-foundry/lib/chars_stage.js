//
import * as A from './api.js';
import { instance, boxOf, boxIn } from './chars.js';
import { fromItem, wrapSkin, solves } from './chars_adapt.js';
import { loadHost } from './chars_env.js';
import { extract } from './soft.js';
export { stageRequest } from './chars_carry.js';
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);

let HOST = null;
/*                                                                            */
export async function stageHost() {
  HOST ||= (await loadHost()) || {};
}
//
function passOn(C, name, pick) {
  let f;
  Object.defineProperty(C, name, {
    configurable: true,
    enumerable: true,
    get: () => f,
    set: (g) => {
      f =
        typeof g !== 'function'
          ? g
          : function (...a) {
              const r = g.apply(this, a);
              try {
                const [fn, o] = pick(a),
                  b = fn?.bake ?? o?.bake,
                  q = fn?.gpu ?? o?.gpu;
                if (b !== undefined || q !== undefined)
                  for (const id of list(r)) {
                    const it = C.byId?.get(id);
                    if (it)
                      it.o = {
                        ...it.o,
                        ...(b !== undefined ? { bake: b } : {}),
                        ...(q !== undefined ? { gpu: q } : {}),
                      };
                  }
              } catch {}
              return r;
            };
    },
  });
}
export function stageHook(C) {
  C._charHost = { tag: stageTag, has: stageHas, drop: stageDrop, carry: stageCarry, count: stageCount };
  if (!HOST || HOST.skeleton === undefined) return;
  passOn(C, 'deform', ([a, b, c, d]) => {
    const [f, o] = typeof a === 'string' ? [c, d] : [b, c];
    return typeof f === 'function' ? [f, o] : [f?.fn || f?.update || f?.deform, f];
  });
  passOn(C, 'soft', ([s, o]) => [Array.isArray(s) ? null : s, o]);
  passOn(C, 'cable', ([a, b, c]) => [null, typeof a === 'string' ? c : b]);
  let skin;
  Object.defineProperty(C, 'skin', {
    configurable: true,
    enumerable: true,
    get: () => skin,
    set: (f) => {
      skin = typeof f === 'function' && C.contract && C.mesh ? wrapSkin(C, f, HOST?.skeleton) : f;
    },
  });
}
//
function track(C, I) {
  const who = I.o.who ?? /(?:^|[-_.:])([ab])(?:$|[-_.:])/i.exec(I.id)?.[1];
  if (!who || I.o.track === false || C.crew?.[String(who).toLowerCase()] || /tether|cable|tube|line/i.test(I.id))
    return;
  const head = I.ch.bones.find((b) => /head|helmet/i.test(b.name))?.name;
  const tr = C.track(who, (t) => {
    const st = I.at(t);
    if (!st) return null;
    const { min, max } = boxIn(I.ch, st, st.m),
      h = head && I.bone(head, t);
    return { center: A.mix(min, max, 0.5), min, max, root: st.m, ...(h ? { head: [h[12], h[13], h[14]] } : {}) };
  });
  tr.points = (t) => {
    const r = tr.get(t);
    return r && Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => r[(i >> k) & 1 ? 'max' : 'min'][k]));
  };
}

export function stageAdd(C, a, b, c) {
  if (typeof a === 'string') {
    c = { ...(c || {}), id: a };
    a = b;
    b = c;
  }
  const succ = C.contract && typeof C.track === 'function';
  if (succ && solves(HOST?.skeleton) && !a?.__inst && !a?.__char) {
    const inl = a && !Array.isArray(a) && (a.character || a.char || a.data) && !a.pieces && !a.meshes && !a.positions,
      d = inl ? a.character || a.char || a.data : a,
      o = inl ? a : b || {};
    const L = Array.isArray(d) ? d : d?.pieces || d?.meshes;
    if (
      L &&
      !o.skeleton &&
      !o.bones &&
      !d.skeleton &&
      !d.bones &&
      L.some((p) => p && (p.skin || p.joints || HOST.skeleton.index?.[p.bone] != null))
    ) {
      if (inl) a = { ...a, skeleton: HOST.skeleton };
      else b = { ...o, skeleton: HOST.skeleton };
    }
  }
  const I = instance(a, b || {}),
    xf = C.xf,
    prefix = C.prefix || '';
  I.staged = true;
  I.duration = C.duration;
  I.id = prefix + I.id;
  const parent = I.o.parent;
  if (parent != null || xf)
    I.host = (t) => {
      if (parent == null) return xf;
      const it = C._find(parent, prefix);
      if (!it) throw new Error(`stage: ${I.id} has unknown parent ${parent}`);
      return C._world(it, t);
    };
  (C.chars ||= []).push(I);
  //
  (C.charById ||= new Map()).set(I.id, I);
  if (succ) {
    (C._charTrack ||= []).push(I);
    if (!C._charSettle && C._settle) {
      C._charSettle = true;
      const s0 = C._settle;
      C._settle = async () => {
        await s0();
        for (const K of C._charTrack)
          try {
            track(C, K);
          } catch {}
      };
    }
  }
  return I;
}
/*                                                                                                                      */
export function stageAdopt(C) {
  const cf = C.ctx?.config?.characters;
  if (cf === false || cf?.off || cf?.adopt === false) return;
  for (const it of C.items) {
    if (!it.o?.deform || it.charAdopted) continue;
    try {
      const r = fromItem(it, extract);
      if (!r) continue;
      const I = instance(r.data, { ...r.o, id: it.id, pose: r.pose, at: (t) => C._world(it, t), bounds: false });
      for (const u of [0, 0.5, 1]) I.at(u * C.duration);
      I.cache.clear();
      I.staged = true;
      I.duration = C.duration;
      I.adopted = it;
      (C.chars ||= []).push(I);
      (C.charById ||= new Map()).set(I.id, I);
      it.charAdopted = I;
    } catch (e) {
      console.warn(`characters: ${it.id} stays on the CPU: ${e.message}`);
    }
  }
}
export const stageTake = (C, l) => {
  for (const c of list(l)) stageAdd(C, c);
};
export function stageAbsorb(C, W) {
  for (const I of W.chars || []) (C.chars ||= []).push(I);
  if (W.charById) for (const [k, v] of W.charById) (C.charById ||= new Map()).set(k, v);
}
export const stageFind = (C, id, prefix) => C.charById && (C.charById.get((prefix || '') + id) || C.charById.get(id));
/*                                                             */
export function stageWorld(I, t, joint) {
  if (joint != null) return I.bone(joint, t);
  return I.at(t)?.m || null;
}
export function stageGrow(C, B, grow) {
  for (const I of C.chars || []) {
    if (I.o.bounds === false) continue;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const st = I.at(u * C.duration);
      if (st) grow(B, boxOf(I.ch, st), st.m);
    }
  }
}
export function stageOut(C, W, duration) {
  if (!C.chars?.length) return {};
  return {
    characters: C.chars.map((I) => {
      I.duration = duration;
      I.cache.clear();
      if (!W) return I;
      return {
        ...I,
        at: (t, f) => {
          const s = I.at(t, f);
          return s && (s.w2 ||= { ...s, m: A.m4mul(W, s.m) });
        },
      };
    }),
  };
}

//
/*                                                                        */
export function stageTag(C, mark, slot) {
  for (const I of (C.chars || []).slice(mark)) I.slot = slot;
}
export const stageHas = (C, mark, test) => (C.chars || []).slice(mark).some(test);
/*                                                                                                   */
export function stageDrop(C, mark, test = () => true) {
  if (!C.chars?.length) return;
  C.chars = C.chars.filter((I, i) => {
    if (i < mark || !test(I)) return true;
    if (C.charById?.get(I.id) === I) C.charById.set(I.id, { ...I, at: () => null, bone: () => null });
    return false;
  });
}
/*                                                       */
export function stageCarry(C, mark, X) {
  for (const I of (C.chars || []).slice(mark)) {
    const h = I.host;
    I.host = h
      ? (t, f) => {
          const m = h(t, f);
          return m && A.m4mul(X, m);
        }
      : () => X;
    I.cache.clear();
  }
}
export function stageCount(C, items) {
  for (const I of C.chars || []) {
    if (I.adopted) continue;
    const s = (items[I.slot || '?'] ||= { n: 0, moving: 0, deform: 0, tris: 0 });
    s.n++;
    s.moving++;
    s.chars = (s.chars || 0) + 1;
    s.tris += (I.ch?.I?.length || 0) / 3;
  }
}
