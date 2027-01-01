import { HOSTS } from './hosts.js';
export async function lodAttach(ctx, reef) {
  const L = reef.parts.corals?.lod;
  if (!L) return;
  for (const h of HOSTS) await h.install?.(ctx, reef, L);
  const e = ctx.engine,
    add = e.add;
  e.add = function (m) {
    const r = add.call(this, m);
    if (m === reef) {
      const inner = m.drawOpaque;
      m.drawOpaque = (pass, state) => {
        L.draw(pass, state);
        inner.call(m, pass, state);
      };
      e.add = add;
    }
    return r;
  };
  const prev = e.afterBuild;
  e.afterBuild = async (scene) => {
    try {
      await L.late(scene);
    } catch (err) {
      console.error('lod late:', err);
    }
    try {
      await prev?.(scene);
    } finally {
      e.lodSeen?.release?.();
      e.lodSeen = null;
    }
  };
}
