import * as FIN from './light/finish.js';
import * as STALL from './light/stall.js';
import { install as hook } from './light/hooks.js';

const optOf = (S) => (S && S.opts ? S.opts.light : undefined);
const off = (S) => {
  const o = optOf(S);
  return o === 0 || o === false || o === '0';
};
const st = { on: false, rig: null };
const arm = (S) => {
  FIN.install();
  const o = optOf(S);
  if (!(o && (o.room === 0 || o.room === false))) STALL.install();
  if (!(o && o.shape === 0)) hook();
};

export function scene(S) {
  if (!off(S) && !(S && S.opts && S.opts.clay)) arm(S);
}

export async function world(S) {
  if (off(S) || (S.opts && S.opts.clay) || typeof GPUDevice === 'undefined') return;
  arm(S);
  try {
    const M = await import('./light/main.js');
    await M.setup(
      S,
      st,
      typeof optOf(S) === 'object' ? optOf(S) : typeof optOf(S) === 'string' ? { use: optOf(S) } : {},
    );
  } catch (e) {
    console.warn('light: rig unavailable (' + (e.stack || e) + ')');
    st.on = false;
  }
}
