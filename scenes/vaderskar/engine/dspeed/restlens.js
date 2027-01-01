const near = (a, b, e) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
const known = (table, s) => {
  const k = s && table[s.name];
  return k &&
    near(s.from?.position, k.from, 0.5) &&
    near(s.to?.position, k.to, 0.5) &&
    near(s.mid?.target, k.at, 1.5) &&
    Math.abs(s.mid.fovY - k.fov) < 0.5
    ? k
    : null;
};

export function install(E, r) {
  const cfg = { most: 1.1, shots: {}, ...r.cfg };
  const X = E.post?.dspeed;
  if (!X) return r.skip('post passes not reachable');
  r.late(async () => {
    await Promise.allSettled(r.P.late.slice(0, r.P.late.indexOf(mine)));
    const inner = X.choose;
    if (!inner) return r.skip('no reduced depth of field');
    let on = true,
      rested = 0;
    const memo = new Map();
    X.choose = (enc, F, S, k, u) => {
      if (on && F?.shot && !F.override && !r.P.indoors() && Math.abs(S.T.outW / S.T.outH - 16 / 9) < 0.05) {
        let s = memo.get(F.shot);
        if (s === undefined) memo.set(F.shot, (s = known(cfg.shots, F.shot)));
        const rInf = u[32],
          focus = u[33],
          rmax = u[34],
          far = u[35];
        if (s && Math.min(rInf * far, rmax) <= 0.5 && rInf * (focus / s.z - 1) <= (cfg.most * S.T.outH) / 1080) {
          rested++;
          return false;
        }
      }
      return inner(enc, F, S, k, u);
    };
    r.toggle((v) => {
      on = v;
    });
    r.live(() => ({ rested }));
    r.ok({ shots: Object.keys(cfg.shots) });
  });
  const mine = r.P.late[r.P.late.length - 1];
}
