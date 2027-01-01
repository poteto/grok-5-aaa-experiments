const PROBES = [
  [0, -0.3],
  [-0.8, -0.2],
  [0.8, -0.2],
  [-0.5, -0.7],
  [0.5, -0.7],
  [0, 0.1],
];
const REACH = [1, 3];

export function install(E, r) {
  const cfg = { px: 1.5, frames: 4, ...r.cfg };
  r.P.mirror = cfg;
  let on = true,
    held = null,
    age = 0,
    gen = 0,
    drawn = 0,
    kept = 0;
  const drop = () => {
    held = null;
  };
  E.modules.push({
    onParam() {
      gen++;
    },
    setSun() {
      gen++;
    },
    terrainChanged() {
      gen++;
    },
    resize: drop,
  });
  const drift = (a, cam, H) => {
    let worst = 0;
    const f = Math.max(4, a.focus);
    for (const k of REACH)
      for (const [sx, sy] of PROBES) {
        const d = f * k,
          x = sx * a.tx * d,
          y = sy * a.ty * d;
        const w = [0, 1, 2].map((i) => a.pos[i] + a.f[i] * d + a.r[i] * x + a.u[i] * y - cam.position[i]);
        const z = w[0] * cam.fwd[0] + w[1] * cam.fwd[1] + w[2] * cam.fwd[2];
        if (z <= 0.01) return 1e9;
        const qx = (w[0] * cam.right[0] + w[1] * cam.right[1] + w[2] * cam.right[2]) / z / cam.tanX;
        const qy = (w[0] * cam.up[0] + w[1] * cam.up[1] + w[2] * cam.up[2]) / z / cam.tanY;
        worst = Math.max(worst, Math.hypot(((qx - sx) * cam.tanX) / cam.tanY, qy - sy) * H * 0.5);
      }
    return worst;
  };
  E.dspeedHold = (F, refl) => {
    if (!on || r.P.indoors()) {
      held = null;
      return false;
    }
    const cam = F.cam,
      T = E.T;
    const key = `${gen}|${F.sunName}|${E.disabled.size}|${E.dbg}|${F.shot ? F.shot.index : -1}|${E.draws.length}`;
    const limit = cfg.frames;
    if (
      held &&
      !F.reset &&
      !F.cut &&
      held.T === T &&
      held.key === key &&
      age < limit - 1 &&
      Math.abs(F.t - held.t) < 0.25 &&
      drift(held, cam, 1080) < cfg.px
    ) {
      age++;
      kept++;
      F.reflectionViewProj = held.vp;
      return true;
    }
    age = 0;
    drawn++;
    const h = (held = {
      T,
      key,
      t: F.t,
      focus: F.focus || 30,
      pos: Array.from(cam.position),
      f: Array.from(cam.fwd),
      r: Array.from(cam.right),
      u: Array.from(cam.up),
      tx: cam.tanX,
      ty: cam.tanY,
      vp: null,
    });
    h.F = F;
    return false;
  };
  E.modules.push({
    beforeOpaque(f, F) {
      if (held && held.F === F) {
        held.vp = F.reflectionViewProj;
        held.F = null;
        if (!held.vp) held = null;
      }
    },
  });
  r.toggle((v) => {
    on = v;
    held = null;
  });
  r.live(() => ({ drawn, kept }));
  r.ok({ px: cfg.px, frames: cfg.frames });
}
