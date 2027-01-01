export const counts = (globalThis.__crownCounts ||= {});
const CH = 'crown-counts';
const inPage = typeof window !== 'undefined';
if (inPage && typeof BroadcastChannel !== 'undefined' && !globalThis.__crownCh) {
  const ch = (globalThis.__crownCh = new BroadcastChannel(CH));
  ch.onmessage = (e) => {
    counts[e.data.id] = e.data.s;
  };
}
export function tell(id, s) {
  counts[id] = s;
  if (
    inPage ||
    typeof BroadcastChannel === 'undefined' ||
    (typeof importScripts === 'undefined' && typeof WorkerGlobalScope === 'undefined')
  )
    return;
  try {
    const ch = new BroadcastChannel(CH);
    ch.postMessage({ id, s });
    ch.close();
  } catch {}
}
