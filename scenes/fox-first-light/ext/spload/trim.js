import { opt } from './wait.js';

export const base = (globalThis.__sploadBase ||= (() => {
  const b = { raw: null, see: null };
  if (typeof GPUDevice === 'undefined') return b;
  const D = GPUDevice.prototype,
    mk = (b.raw = D.createShaderModule);
  D.createShaderModule = function (d) {
    const m = mk.call(this, d);
    if (b.see) b.see(m, d);
    return m;
  };
  return b;
})());

export async function trim(ctx, K, st, undo) {
  const C = await opt('../../engine/compile.js');
  if (K.unused && ctx.world.prey && ctx.options.preyVole !== false && C?.policy && C.want) {
    const X = await opt('../prey/ext.js');
    if (typeof X?.debugState === 'function' && X.ext?.stage?.prey?.hideStock) {
      const L = new Set(['prey', 'preyFringe', 'preyFringeZ', 'preyShadow']),
        held = [];
      const hold = C.policy.hold,
        was = C.policy.held;
      let mine = false;
      let live = true;
      const h1 = (C.policy.hold = (d) => {
        mine = false;
        if (hold?.(d)) return true;
        return (mine = live && L.has(d?.label) && C.policy.held === h2);
      });
      const h2 = (C.policy.held = (p) => {
        if (mine) {
          mine = false;
          held.push(p);
        } else was?.(p);
      });
      st.unused = 0;
      undo.push(() => {
        live = false;
        if (C.policy.hold === h1) C.policy.hold = hold;
        if (C.policy.held === h2) C.policy.held = was;
      });
      return () => {
        live = false;
        st.unused = held.length;
        if (!held.length) return;
        let ok = false,
          S = null;
        try {
          S = X.debugState();
          ok = !!(S.on && S.ready && !S.err && !S.earlyFail && S.hidden?.length);
        } catch {}
        if (!ok) {
          for (const p of held) C.want(p);
          st.unused = 0;
          if (!S || !('ready' in S) || !('hidden' in S)) st.skip.push('unused: prey state changed');
        }
      };
    } else if (X) st.skip.push('unused: prey changed');
  }
  return null;
}
