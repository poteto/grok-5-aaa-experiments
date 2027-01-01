const LOST = 0x9242,
  OOM = 0x0505;
const LONGEST = 20000,
  TIMES = 60,
  CEILING = 60000;
export class Stop extends Error {}
export function watch(gl, opt = {}) {
  const o = opt && opt.cs === undefined ? {} : opt && opt.cs;
  const live = !!o,
    seen = [];
  let fixed = (o && o.longest) || 0;
  let at = '',
    held = 0,
    worst = 0,
    worstAt = '';
  const limit = () => {
    if (fixed) return fixed;
    if (seen.length < 5) return LONGEST;
    const mid = [...seen].sort((a, b) => a - b)[seen.length >> 1];
    return Math.min(CEILING, Math.max(LONGEST, TIMES * mid));
  };
  const where = () => (at ? ' at ' + at : '');
  const hex = (e) => '0x' + Number(e).toString(16);
  const check = (e) => {
    if (!e) return;
    if (e === LOST || gl.isContextLost()) throw new Stop('context lost' + where());
    throw new Stop((e === OOM ? 'out of GPU memory' : 'GL error ' + hex(e)) + where());
  };
  const G = {
    live,
    set(c) {
      if (c && c.longest) fixed = c.longest;
    },
    job(k) {
      at = k;
    },
    saw(e) {
      if (e && !held) held = e;
    },
    alive() {
      if (live && gl.isContextLost()) throw new Stop('context lost' + where());
    },
    drew(ms) {
      if (!live) return;
      G.alive();
      const e = held || gl.getError();
      held = 0;
      check(e);
      if (ms > worst) {
        worst = ms;
        worstAt = at;
      }
      if (ms > (fixed || LONGEST) && ms > limit()) throw new Stop(`draw took ${Math.round(ms)} ms` + where());
      seen.push(ms);
    },
    target(f) {
      if (!live) return;
      G.alive();
      const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (s === gl.FRAMEBUFFER_COMPLETE) return;
      G.alive();
      check(gl.getError());
      throw new Stop('target incomplete ' + hex(s) + where());
    },
    note() {
      return live && worst ? { worst: Math.round(worst), worstAt } : {};
    },
    why(e) {
      return live && gl.isContextLost() ? 'context lost' + where() : String(e && e.message);
    },
  };
  if (live) gl.getError();
  return G;
}
