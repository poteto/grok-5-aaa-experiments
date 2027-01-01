import { PARTS } from './list.js';
const num = (v) => (v == null ? null : +v);
export function saveHub(engine, r) {
  if (engine.save) return engine.save;
  const t = engine.options?.tune || {},
    all = num(t.save) !== 0;
  const H = (engine.save = { all, parts: {}, cam: null, time: 0, shot: 0, onPath: false, aspect: 16 / 9 });
  for (const [name, mod] of PARTS) {
    const v = num(t['save_' + name]),
      want = v == null ? all && mod.DEFAULT !== false : v !== 0;
    H.parts[name] = { name, mod, installed: want, on: want, active: false, frames: 0, note: want ? '' : 'off at load' };
  }
  H.set = (name, on) => {
    for (const k in H.parts)
      if ((name === '*' || name === k) && H.parts[k].installed) {
        const S = H.parts[k];
        S.on = !!on;
        if (!on) S.active = false;
        S.apply?.(S.on);
      }
  };
  H.report = engine.saveReport = () =>
    Object.values(H.parts).map((S) => ({
      name: S.name,
      installed: S.installed,
      on: S.on,
      active: !!(S.on && (S.check ? S.check() : S.active)),
      frames: S.frames,
      note: S.note,
    }));
  return H;
}

export function nearPath(a, b, aspect, tol = { pos: 0.02, cos: 0.99995, fov: 0.005 }) {
  if (!a || !b || b.free || Math.abs(aspect - 16 / 9) > 0.01) return false;
  if (Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > tol.pos)
    return false;
  if (Math.abs((b.fovY || a.fovY) / a.fovY - 1) > tol.fov) return false;
  const ax = a.target[0] - a.position[0],
    ay = a.target[1] - a.position[1],
    az = a.target[2] - a.position[2];
  const bx = b.target[0] - b.position[0],
    by = b.target[1] - b.position[1],
    bz = b.target[2] - b.position[2];
  return (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1) > tol.cos;
}
const fail = (engine, S, e) => {
  S.on = S.installed = S.active = false;
  S.note = 'failed: ' + (e?.message || e);
  try {
    S.apply?.(false);
  } catch {}
  (engine.loadLog ||= []).push(`save ${S.name}: ${S.note}`);
  console.warn(`save ${S.name} skipped: ${e}`);
};
export function warmSave(engine, r) {
  const H = saveHub(engine, r);
  for (const S of Object.values(H.parts))
    if (S.installed && S.mod.warm)
      try {
        const p = S.mod.warm(engine, r, S, H);
        p?.catch?.((e) => fail(engine, S, e));
      } catch (e) {
        fail(engine, S, e);
      }
}
export async function installSave(engine, r, cameraAt, duration, ctrl) {
  const H = saveHub(engine, r);
  r.frameHooks.unshift((cam, time) => {
    if (!cam) return;
    const a = cameraAt(time);
    H.cam = cam;
    H.time = time;
    H.shot = a.shot ?? 0;
    H.aspect = r.ow / r.oh;
    H.onPath = nearPath(a, cam, H.aspect);
    H.opening = H.onPath && H.shot === 0;
  });
  for (const S of Object.values(H.parts))
    if (S.installed && S.mod.install) {
      const t0 = performance.now();
      try {
        await S.mod.install(engine, r, S, { cameraAt, duration, ctrl, hub: H });
      } catch (e) {
        fail(engine, S, e);
      }
      S.ms = Math.round(performance.now() - t0);
    }
  (engine.loadLog ||= []).push(
    'save: ' +
      Object.values(H.parts)
        .map(
          (S) =>
            `${S.name} ${S.installed ? 'on' : 'off'}${S.ms ? ' ' + S.ms + 'ms' : ''}${S.note ? ' (' + S.note + ')' : ''}`,
        )
        .join(', '),
  );
}
