export async function makeSplit(dev, sea, box, hole = null) {
  let R;
  try {
    R = await import('../../parcel/rings.js');
  } catch {
    return null;
  }
  if (!R.buildRings || !R.ringSplitter || !R.RING || !sea.sets || !sea.u) return null;
  const mesh = R.buildRings(),
    M = R.RING.cells;
  if (
    mesh.sets.length !== sea.sets.length ||
    mesh.sets.some((s, i) => s[0] !== sea.sets[i][0] || s[1] !== sea.sets[i][1])
  )
    return null;
  const src = mesh.indices,
    out = new Uint32Array(M * M * 6 * 8);
  const ib = dev.createBuffer({
    label: 'seamSplit',
    size: out.byteLength,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  const key = new Float32Array(64).fill(NaN);
  const far = [],
    near = [],
    G = R.ringSplitter(src, out);
  const S = {
    ib,
    far,
    near,
    parts: G.parts,
    update(pick, open = false) {
      const u = sea.u;
      let same = S.open === open;
      S.open = open;
      for (let l = 0; l < pick.length; l++)
        if (key[l * 4] !== u[l * 4] || key[l * 4 + 1] !== u[l * 4 + 1] || key[l * 4 + 2] !== pick[l]) {
          same = false;
          key[l * 4] = u[l * 4];
          key[l * 4 + 1] = u[l * 4 + 1];
          key[l * 4 + 2] = pick[l];
        }
      if (same) return;
      let n = 0;
      far.length = near.length = 0;
      G.begin();
      for (let l = 0; l < pick.length; l++) {
        const [s0, cnt] = mesh.sets[pick[l]],
          cx = u[l * 4],
          cz = u[l * 4 + 1],
          sp = u[l * 4 + 2],
          ext = (M / 2) * sp,
          mg = 2 * sp;
        const x0 = box[0] - mg,
          z0 = box[1] - mg,
          x1 = box[2] + mg,
          z1 = box[3] + mg;
        if (cx + ext < x0 || cx - ext > x1 || cz + ext < z0 || cz - ext > z1 || sp > 16 || n + cnt > out.length) {
          far.push(null);
          near.push(null);
          continue;
        }
        const a0 = Math.floor((x0 - cx) / sp),
          a1 = Math.ceil((x1 - cx) / sp),
          b0 = Math.floor((z0 - cz) / sp),
          b1 = Math.ceil((z1 - cz) / sp);
        const f0 = n,
          [mid, end] = G.split(
            l,
            s0,
            cnt,
            a0,
            a1,
            b0,
            b1,
            open && hole
              ? (g) => {
                  const x = cx + g * sp,
                    e = 1.5 * sp;
                  return x > hole[0] + e && x + sp < hole[2] - e;
                }
              : null,
            (g) => {
              const z = cz + g * sp,
                e = 1.5 * sp;
              return z > hole[1] + e && z + sp < hole[3] - e;
            },
            n,
          );
        far.push([f0, mid - f0]);
        near.push([mid, end - mid]);
        n = end;
      }
      if (n) dev.queue.writeBuffer(ib, 0, out, 0, n);
    },
  };
  return S;
}

export function farPass(sea, S) {
  const P = { target: null, mine: false, done: [] };
  for (const k of [
    'setPipeline',
    'setBindGroup',
    'setVertexBuffer',
    'draw',
    'drawIndirect',
    'drawIndexedIndirect',
    'setViewport',
    'setScissorRect',
    'setBlendConstant',
    'setStencilReference',
    'executeBundles',
    'pushDebugGroup',
    'popDebugGroup',
    'insertDebugMarker',
    'beginOcclusionQuery',
    'endOcclusionQuery',
  ])
    P[k] = (...a) => P.target[k](...a);
  P.setIndexBuffer = (b, f, ...a) => {
    P.mine = false;
    P.orig = b === sea.ib;
    P.target.setIndexBuffer(b, f, ...a);
  };
  P.drawIndexed = (n, inst, first, base, l) => {
    const f = P.orig && S.far[l],
      q = f && sea.sets[sea.pick[l]];
    if (!q || q[0] !== first || q[1] !== n) {
      if (P.mine) {
        P.target.setIndexBuffer(sea.ib, 'uint32');
        P.mine = false;
      }
      P.target.drawIndexed(n, inst, first, base, l);
      return;
    }
    P.done[l] = true;
    if (!f[1]) return;
    if (!P.mine) {
      P.target.setIndexBuffer(S.ib, 'uint32');
      P.mine = true;
    }
    P.target.drawIndexed(f[1], 1, f[0], 0, l);
  };
  return P;
}
