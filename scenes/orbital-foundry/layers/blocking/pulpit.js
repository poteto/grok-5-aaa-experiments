//
export function hidePulpit(scene) {
  const I = scene.get(scene.yard?.id ?? 'yard-main');
  if (!I || !I.groups.includes('pulpit')) return null;
  //
  const m = new Float32Array(16);
  m[12] = I.rest[12];
  m[13] = I.rest[13];
  m[14] = I.rest[14];
  m[15] = 1;
  return {
    models: {},
    instances: [],
    update(f, out) {
      out.setMatrix(I.id, 'pulpit', m);
    },
  };
}
