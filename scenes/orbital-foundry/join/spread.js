// Spreads the cost of switching an idle host to another shot over several frames.
// Most of that cost is level-of-detail selection, run by hooks the engine keeps in a shared registry. One
// off-screen frame is drawn with those hooks held back, then the hooks run a few at a time on what that frame
// saw. The caller finishes with an ordinary frame, which selects again and so settles the final state.
export function spreader(win) {
  const R = win?.[Symbol.for('of.lod')];
  const hooks = R?.hooks?.frame;
  if (!Array.isArray(hooks) || !hooks.length) return null;
  return {
    /** draw(): draws the off-screen frame. Returns a function that does the next slice and says whether more is left. */
    begin(draw, budget = 4) {
      const held = hooks.slice();
      let seen = null;
      hooks.length = 0;
      hooks.push((view, st, list) => {
        seen = [view, st, list, R.frame];
      });
      try {
        draw();
      } finally {
        hooks.length = 0;
        hooks.push(...held);
      }
      if (!seen) return null;
      let i = 0;
      return () => {
        const end = performance.now() + budget,
          [view, st, list, frame] = seen;
        if (R.frame !== frame) return false; // the host drew meanwhile
        while (i < held.length && performance.now() < end) {
          const h = held[i++];
          if (!hooks.includes(h)) continue;
          try {
            h(view, st, list);
          } catch {}
        }
        return i < held.length;
      };
    },
  };
}
