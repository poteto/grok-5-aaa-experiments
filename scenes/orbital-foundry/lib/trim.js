//
//
//
//
//
const left = (T, flag, mod, config) =>
  !T || mod[flag] ? null : Object.fromEntries(Object.entries(T).filter(([k]) => !(k in (config.lightingLook || {}))));
export function trimShots(shots, mod, config = {}) {
  const close = left(config.closeLook, 'CLEAN_REFLECTIONS', mod, config),
    all = left(config.steadyLook, 'STEADY_SLOTS', mod, config);
  for (const s of shots) {
    const c = s.camera,
      d = Math.hypot(...c.position.map((v, i) => v - s.focus.center[i]));
    const framed = Math.max(s.focus.radius, d * Math.tan((c.fovY * Math.PI) / 360) * 1.8);
    const t = { ...all, ...(framed < 250 ? close : null) };
    if (Object.keys(t).length) s.look = { ...t, ...s.look };
  }
}
export const trimmed = (mod) => ({
  ...mod,
  createLighting: (ctx) => {
    trimShots(ctx.shots, mod, ctx.config);
    return mod.createLighting(ctx);
  },
});

//
//
export function trimPlumes(S, mod, config = {}) {
  const T = config.plumeTrim;
  if (!T || mod.CAPABILITIES?.leanPlumes) return config.fxConfig;
  const F = config.fxConfig || {},
    o = {};
  const put = (id, radius, I, sock) => {
    const th = I?.model.meta?.thrusters,
      s = sock && I?.model.sockets.find((q) => q.name === sock);
    const k = I ? Math.hypot(I.rest[0], I.rest[1], I.rest[2]) || 1 : 1;
    const drive = !th?.main || sock == null || th.main.includes(sock) || !!th.tow?.includes(sock);
    const r = s?.size > 0 ? Math.min(radius, s.size * k) : radius * T.shrink;
    o[id] = { radius: r, length: 0.01 * r, gain: drive ? T.main : T.jet };
  };
  for (const b of S.burns || []) {
    if (b.take == null || o[b.id]) continue;
    const t = S.takes.find((q) => q.id === b.take),
      n = String(b.id).split(':plume.')[1];
    put(
      b.id,
      b.radius,
      Object.values(t?.instances || {})
        .map((i) => S.get(i))
        .find((I) => I?.model.meta?.thrusters && I.model.sockets.some((s) => s.name === n)),
      n,
    );
  }
  for (const e of S.emitters || [])
    if (e?.type === 'plume' && e.attach?.socket && e.radius > 0)
      put(e.id, e.radius, S.get(e.attach.id), e.attach.socket);
  return { ...F, lightGain: { plume: T.light, ...F.lightGain }, overrides: { ...o, ...F.overrides } };
}
