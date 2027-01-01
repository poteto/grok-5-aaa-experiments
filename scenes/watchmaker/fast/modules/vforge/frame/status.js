export const SAVINGS = ['submit', 'unify', 'merge', 'lean', 'keep'];
const yes = (what) => ({ on: true, what });
const no = (what, lost = false) => (lost ? { on: false, what, lost: true } : { on: false, what });
const list = (a) => a.join(', ');
const READ = {
  submit: (q) => yes(`${q.lists} programs`),
  unify: (q) =>
    q.skipped
      ? no(q.skipped, true)
      : q.programs
        ? yes(`${q.shared} layouts share ${q.programs} programs`)
        : no('shared programs did not build', true),
  merge: (q) => (q.length ? yes(list(q)) : no('no doubled calls')),
  lean(q) {
    if (q.lapsed) return no('approval lapsed with changed lighting', true);
    return q.used ? yes(`${q.used} shots`) : no('approved in no shot');
  },
  keep: (q) =>
    q.programs
      ? yes(`${q.programs} shaders` + (q.fallback ? `, ${q.fallback} fallbacks` : ''))
      : no('no shader uses the fixed layout'),
};
export function status(report, S) {
  const out = {};
  for (const k of SAVINGS) {
    try {
      const q = report[k];
      if (!S.on || !S[k]) out[k] = no('switched off');
      else if (q === undefined) out[k] = no('needs a reload');
      else if (typeof q === 'string') {
        const why = (report.aside || []).find((m) => m.startsWith(k + ': '));
        out[k] =
          q === 'none'
            ? no(k === 'submit' ? 'unfamiliar submission code' : 'nothing to apply to', k === 'submit')
            : q === 'not running'
              ? no(q)
              : no(why ? why.slice(k.length + 2) : q, !/^off: |set for this session/.test(q));
      } else out[k] = READ[k](q);
    } catch (e) {
      out[k] = no('unknown');
    }
  }
  return out;
}
export function line(A) {
  const on = [],
    off = [];
  for (const k in A) (A[k].on ? on : off).push(A[k].on && !A[k].lost ? k : `${k} (${A[k].what})`);
  return `active: ${on.join(', ') || 'none'}` + (off.length ? `; inactive: ${off.join(', ')}` : '');
}
export function teller(say = (m) => console.warn(m)) {
  const told = new Set();
  return (A) => {
    const L = Object.keys(A).filter((k) => A[k].lost && !told.has(k));
    if (!L.length) return;
    for (const k of L) told.add(k);
    say('[vfframe] savings not at work: ' + L.map((k) => `${k}: ${A[k].what}`).join('; '));
  };
}
