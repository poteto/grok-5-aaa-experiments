export function noteScene(engine) {
  const t = engine.options?.tune || {};
  engine.renderer.fastShaders =
    (engine.seed ?? 1) === 1 &&
    !engine.only &&
    !Object.keys(t).length &&
    !globalThis.__spdRecord &&
    !globalThis.__engRecord;
}
export const fastShaders = (r) => !!r.fastShaders;

export function joinGroups(r, m, layer, like) {
  const G = r.fastGroups;
  if (!G || !G.open() || !like?.mbuf || like.material.sceneCopy || !G.accepts(m, layer)) return null;
  const pl = r._getPipeline(m, layer);
  const d = r.device,
    src = like.material,
    mp = new Float32Array(36);
  mp.set(src.params || [], 0);
  if (src.params2) mp.set(src.params2, 16);
  mp.set(pl.sel, 32);
  const mbuf = d.createBuffer({
    size: 144,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: 'fast-shaders',
  });
  d.queue.writeBuffer(mbuf, 0, mp);
  const matBG = d.createBindGroup({
    layout: r.matLayout,
    entries: [
      { binding: 0, resource: { buffer: mbuf } },
      { binding: 1, resource: (src.tex0 || r.whiteTex).createView() },
      { binding: 2, resource: (src.tex1 || r.whiteTex).createView() },
    ],
  });
  G.guests.push({ pl, mbuf });
  return { pl, matBG };
}

export function keepGuest(r, pl, mbuf) {
  const G = r.fastGroups;
  if (!G) return;
  r.device.queue.writeBuffer(mbuf, 128, pl.sel);
  G.guests.push({ pl, mbuf });
}

export function shadowsAhead(r) {
  for (const o of r.objects)
    if (o.pl?.lazy?.shadowPipe && !o.pl.transparent && (o.dynShadow || o.material?.name === 'creature'))
      void o.pl.shadowPipe;
}
