const isEngineNode = (n) => n && typeof n.updateWorldMatrix === 'function' && n.worldMatrix;
export function isPlainTree(n) {
  return !!n && !isEngineNode(n) && typeof n === 'object';
}
function sameArr(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
const finite = (a) => {
  if (!a) return true;
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false;
  return true;
};
export function adaptPlainTree(ctx, plainRoot, opts = {}) {
  const links = [];
  const byPlain = new Map();
  const matRef = opts.material || ((m) => m);
  const bad = [];
  const meshFor = (mesh, dynamic, name) => {
    if (!finite(mesh.positions)) {
      bad.push(name || 'mesh');
      return null;
    }
    if (!finite(mesh.normals)) {
      bad.push((name || 'mesh') + ' (normals)');
      return null;
    }
    return ctx.mesh(mesh, dynamic ? { dynamic: true } : {});
  };
  function build(p) {
    const desc = { name: p.name || '' };
    for (const k of [
      'position',
      'rotation',
      'quaternion',
      'euler',
      'eulerDeg',
      'scale',
      'matrix',
      'visible',
      'castShadow',
      'receiveShadow',
      'renderOrder',
      'frustumCulled',
      'tags',
      'light',
      'morphWeights',
      'materialParams',
      'userData',
      'mobility',
    ]) {
      if (p[k] !== undefined) desc[k] = p[k];
    }
    const pm = p.mesh ? meshFor(p.mesh, p.dynamic || p.mesh.dynamic, p.name) : null;
    if (pm) {
      desc.mesh = pm;
      desc.material = matRef(p.material || 'default');
      if (p.instances) desc.instances = p.instances;
      if (p.instanceData) desc.instanceData = p.instanceData;
      if (p.instanceColors) desc.instanceColors = p.instanceColors;
    }
    if (p.skeleton) desc.skeleton = p.skeleton;
    const n = ctx.node(desc);
    const link = {
      p,
      n,
      matrix: p.matrix ? new Float32Array(p.matrix) : null,
      pos: p.position ? Array.from(p.position) : null,
      rot: p.rotation ? Array.from(p.rotation) : p.quaternion ? Array.from(p.quaternion) : null,
      scl:
        p.scale !== undefined
          ? typeof p.scale === 'number'
            ? [p.scale, p.scale, p.scale]
            : Array.from(p.scale)
          : null,
      mesh: p.mesh,
      meshVersion: p.mesh && p.mesh.version,
      prims: [],
      instVersion: p.instanceVersion,
    };
    if (p.primitives) {
      for (const pr of p.primitives) {
        const mesh = pr.mesh;
        const inst = mesh.instances || pr.instances;
        const data = mesh.instances ? { ...mesh, instances: undefined } : mesh;
        const dynamic = pr.dynamic || mesh.dynamic || p.dynamic;
        const name = `${p.name || 'node'}.${pr.slot || 'prim'}`;
        const gm = meshFor(data, dynamic, name);
        if (!gm) continue;
        const child = ctx.node({
          name,
          mesh: gm,
          material: matRef(pr.material || pr.slot || 'default'),
          instances: inst || undefined,
          castShadow: pr.castShadow ?? p.castShadow ?? true,
          receiveShadow: pr.receiveShadow ?? p.receiveShadow ?? true,
          visible: pr.visible ?? true,
        });
        n.add(child);
        link.prims.push({ pr, child, mesh, version: mesh.version, name });
      }
    }
    links.push(link);
    byPlain.set(p, link);
    for (const c of p.children || []) if (c) n.add(isEngineNode(c) ? c : build(c));
    return n;
  }
  const root = build(plainRoot);
  function syncMesh(gpu, src) {
    const data = {};
    for (const k of ['positions', 'normals', 'tangents', 'uvs', 'uvs2', 'colors']) if (src[k]) data[k] = src[k];
    gpu.update(data);
  }
  function sync() {
    for (const l of links) {
      const p = l.p,
        n = l.n;
      if (p.matrix) {
        if (!sameArr(p.matrix, l.matrix)) {
          n.setMatrix(p.matrix);
          l.matrix = l.matrix || new Float32Array(16);
          l.matrix.set(p.matrix);
        }
      } else {
        if (p.position && !sameArr(p.position, l.pos)) {
          n.setPosition(p.position[0], p.position[1], p.position[2]);
          l.pos = Array.from(p.position);
        }
        const r = p.rotation || p.quaternion;
        if (r && !sameArr(r, l.rot)) {
          if (r.length === 4) n.setQuaternion(r);
          else n.setRotation(r[0], r[1], r[2]);
          l.rot = Array.from(r);
        }
        if (p.scale !== undefined) {
          const s = typeof p.scale === 'number' ? [p.scale, p.scale, p.scale] : p.scale;
          if (!sameArr(s, l.scl)) {
            n.setScale(s);
            l.scl = Array.from(s);
          }
        }
      }
      if (p.visible !== undefined && n.visible !== p.visible) n.visible = p.visible;
      if (p.mesh && n.mesh) {
        if (p.mesh !== l.mesh) {
          const g = meshFor(p.mesh, true, p.name);
          if (g) n.mesh = g;
          l.mesh = p.mesh;
          l.meshVersion = p.mesh.version;
        } else if (p.mesh.version !== l.meshVersion || (p.dynamic && p.meshDirty)) {
          syncMesh(n.mesh, p.mesh);
          l.meshVersion = p.mesh.version;
          p.meshDirty = false;
        }
      }
      if (p.instances && n.instances && (p.instanceVersion !== l.instVersion || p.instancesDirty)) {
        if (p.instances instanceof Float32Array) n.instances.matrices.set(p.instances);
        n.instances.markDirty();
        l.instVersion = p.instanceVersion;
        p.instancesDirty = false;
      }
      for (const pl of l.prims) {
        const pr = pl.pr;
        if (pr.visible !== undefined) pl.child.visible = pr.visible;
        if (pr.mesh !== pl.mesh) {
          const g = meshFor(pr.mesh, true, pl.name);
          if (g) pl.child.mesh = g;
          pl.mesh = pr.mesh;
          pl.version = pr.mesh.version;
        } else if (pr.mesh.version !== pl.version || pr.meshDirty) {
          syncMesh(pl.child.mesh, pr.mesh);
          pl.version = pr.mesh.version;
          pr.meshDirty = false;
        }
      }
    }
  }
  if (bad.length)
    console.warn(
      `[integration] skipped ${bad.length} mesh(es) with non-finite vertices: ${bad.slice(0, 8).join(', ')}`,
    );
  return { root, sync, links, bad, nodeFor: (p) => (byPlain.get(p) || {}).n || null };
}
