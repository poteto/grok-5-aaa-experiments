import { INSTALLED } from './active.js';
export const SPEED = { active: [...INSTALLED.active], skipped: [...INSTALLED.skipped], off: {} };
export function spdOff(name, why) {
  SPEED.off[name] = String(why?.message || why).slice(0, 300);
  const i = SPEED.active.indexOf(name);
  if (i >= 0) SPEED.active.splice(i, 1);
  console.info(`speed: ${name} off: ${SPEED.off[name]}`);
}
export function spdNote(name, text) {
  (SPEED.notes ||= {})[name] = text;
}

export async function spdCheck(E, code) {
  const g = E.g,
    parse = g.constructor?.parse;
  if (!g.defer?.active || typeof parse !== 'function') return;
  const d = E.device;
  d.pushErrorScope('validation');
  let m;
  try {
    m = d.createShaderModule({ label: 'spd/check', code: parse.call(g.constructor, code).code });
  } finally {
    d.popErrorScope().catch(() => {});
  }
  const err = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
  if (err) throw new Error(`shader error at line ${err.lineNum}: ${err.message}`);
}
