//
const off = () => {
  const T = globalThis.__cfg || {},
    c = T.lod ?? T.config?.lod;
  return (
    T.dense === false ||
    c === false ||
    c === 0 ||
    c === 'off' ||
    c?.dense === false ||
    c?.on === false ||
    c?.off === true ||
    c?.enabled === false
  );
};

/*                                                                                      */
function seed(m) {
  const M = m.mesh,
    P = M.positions?.length >= 3 ? [M.positions[0], M.positions[1], M.positions[2]] : [0, 0, 0];
  const parts = m.parts?.length ? m.parts : (m.parts = [{ id: 0, name: m.name || 'body' }]);
  const n = parts.length;
  const mesh = {
    positions: new Float32Array(n * 9),
    normals: new Float32Array(n * 9),
    uvs: new Float32Array(n * 6),
    edges: new Float32Array(n * 3).fill(100),
    ao: new Float32Array(n * 3).fill(1),
    partIds: new Uint32Array(n * 3),
    indices: new Uint32Array(n * 3),
  };
  parts.forEach((p, i) => {
    for (let k = 0; k < 3; k++) {
      const v = i * 3 + k;
      mesh.positions.set(P, v * 3);
      mesh.normals[v * 3 + 1] = 1;
      mesh.partIds[v] = p.id ?? i;
      mesh.indices[v] = v;
    }
    p.start = i * 3;
    p.count = 3;
  });
  m.mesh = mesh;
  m.triangles = n;
  if (!m.bounds?.min || !(m.bounds.min[0] <= m.bounds.max[0])) m.bounds = { min: [...P], max: [...P] };
  return true;
}

export function densePrint(m, seeding) {
  if (!m || !(m.dense || m.parts?.some?.((p) => p && p.dense)) || off()) return seeding ? false : '';
  if (seeding) return seed(m);
  let h = 2166136261,
    budget = 20000;
  const mix = (v) => {
    h = Math.imul(h ^ (Math.round(v * 10000) | 0), 16777619);
  };
  const str = (s) => {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  };
  const walk = (o, d) => {
    if (budget-- < 0 || o == null) return;
    const t = typeof o;
    if (t === 'number') return mix(o);
    if (t === 'string' || t === 'boolean') return str(String(o));
    if (t === 'function') return str(String(o).slice(0, 400));
    if (t !== 'object' || d > 7) return;
    if (ArrayBuffer.isView(o)) {
      mix(o.length);
      const st = Math.max(1, (o.length / 16) | 0);
      for (let i = 0; i < o.length; i += st) mix(o[i]);
      return;
    }
    if (Array.isArray(o)) {
      mix(o.length);
      const st = Math.max(1, (o.length / 64) | 0);
      for (let i = 0; i < o.length; i += st) walk(o[i], d + 1);
      return;
    }
    for (const k of Object.keys(o).slice(0, 24)) {
      str(k);
      walk(o[k], d + 1);
    }
  };
  try {
    walk(m.dense, 0);
    m.parts?.forEach((p, i) => {
      if (p?.dense) {
        mix(i);
        walk(p.dense, 0);
      }
      if (p?.meta?.contact != null) {
        mix(i);
        walk(p.meta.contact, 0);
      }
    });
  } catch {}
  return '|dense' + (h >>> 0).toString(36);
}
