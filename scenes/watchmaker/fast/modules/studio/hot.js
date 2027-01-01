const looks = new Map();
export let swapping = false;
export function makeLook(ctx, path, mod, ...args) {
  const lib = ctx.materials,
    own = Object.prototype.hasOwnProperty.call(lib, 'create'),
    mk = lib.create,
    mats = [],
    init = [];
  lib.create = (d) => {
    const m = mk.call(lib, d);
    mats.push(m);
    init.push(JSON.parse(JSON.stringify(d.params || {})));
    return m;
  };
  try {
    return mod.createMaterials(ctx, ...args);
  } finally {
    if (own) lib.create = mk;
    else delete lib.create;
    looks.set(path, { args, mats, mod, init });
  }
}
export const hotEntries = () => [...looks.keys()];
export function swapLook(ctx, path, mod) {
  const L = looks.get(path),
    lib = ctx.materials,
    own = Object.prototype.hasOwnProperty.call(lib, 'create'),
    mk = lib.create,
    def = lib.defineModel,
    queue = L.mats.slice(),
    next = [];
  let bad = false;
  lib.create = (d) => {
    const m = queue.shift();
    if (!m || m.model.name !== (d.model || 'standard')) {
      bad = true;
      throw new Error('materials changed');
    }
    next.push(JSON.parse(JSON.stringify(d.params || {})));
    return m;
  };
  lib.defineModel = (n, d) => {
    try {
      if (!lib.models.has(n)) throw new Error('new model ' + n);
      return def.call(lib, n, d);
    } catch (e) {
      bad = true;
      throw e;
    }
  };
  swapping = true;
  try {
    mod.createMaterials(ctx, ...L.args);
  } catch (e) {
    if (bad) return false;
    throw e;
  } finally {
    swapping = false;
    lib.defineModel = def;
    if (own) lib.create = mk;
    else delete lib.create;
  }
  if (bad || queue.length) return false;
  next.forEach((p, i) => {
    const ch = Object.fromEntries(
      Object.entries(p).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(L.init[i][k])),
    );
    if (Object.keys(ch).length) L.mats[i].set(ch);
  });
  L.init = next;
  return true;
}
export function partOverrides() {
  const groups = new Map();
  return {
    take(hook, part, info, make, body = '') {
      if (!hook) return false;
      let b = hook.forPart(part, info);
      if (b === undefined) return false;
      if (b === null) return true;
      const d = {
        ...make(),
        ...(b.attrs ? b.attrs(part) || {} : {}),
        ...Object.fromEntries(['uvs', 'uvs2', 'colors', 'tangents'].filter((k) => b[k]).map((k) => [k, b[k]])),
      };
      const k = body + '|' + (b.key || b.material.name || '');
      if (!groups.has(k))
        groups.set(k, { key: b.key || b.material.name, body, material: b.material, node: b.node, list: [] });
      groups.get(k).list.push(d);
      return true;
    },
    emit(add) {
      for (const g of groups.values()) add(g.key, mergeMeshes(g.list), g.material, g);
    },
  };
}
export function mergeMeshes(L) {
  const W = { positions: 3, normals: 3, uvs: 2, uvs2: 2, colors: 4, tangents: 4, joints: 4, weights: 4 },
    o = {};
  let nv = 0,
    ni = 0;
  for (const d of L) {
    nv += d.positions.length / 3;
    ni += d.indices.length;
  }
  for (const k in W)
    if (L.some((d) => d[k]))
      o[k] = k === 'joints' ? new Uint16Array(nv * 4) : new Float32Array(nv * W[k]).fill(k === 'colors' ? 1 : 0);
  o.indices = new Uint32Array(ni);
  let v = 0,
    i0 = 0;
  for (const d of L) {
    for (const k in W) if (d[k]) o[k].set(d[k], v * W[k]);
    for (let i = 0; i < d.indices.length; i++) o.indices[i0 + i] = d.indices[i] + v;
    v += d.positions.length / 3;
    i0 += d.indices.length;
  }
  return o;
}
