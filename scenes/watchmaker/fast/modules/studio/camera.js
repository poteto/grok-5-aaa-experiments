const id = (c, i) =>
  typeof c.id === 'string' && !/^\d+$/.test(c.id)
    ? c.id
    : 's' + (typeof (c.id ?? c.shot) === 'number' || /^\d+$/.test(c.id ?? '') ? (c.id ?? c.shot) : i + 1);
export function buildCamera(CM, scene) {
  const K = CM.createCamera
    ? CM.createCamera(scene)
    : { cuts: CM.CUTS || CM.cutList, getCamera: CM.camera || CM.getCamera || CM.cameraAt || CM.default };
  const cuts = K.cuts.map((c, i) => ({
    ...c,
    id: id(c, i),
    t0: c.t0 ?? c.start,
    t1: c.t1 ?? c.end,
    src: c.id ?? c.shot,
  }));
  const getCamera = (t) => {
    const c = K.getCamera(t),
      k = cuts.find((q) => t < q.t1) || cuts[cuts.length - 1];
    return { far: 120000, ...c, shot: typeof c.shot === 'string' && !/^\d+$/.test(c.shot) ? c.shot : k.id };
  };
  return { ...K, cuts, getCamera, module: CM };
}
