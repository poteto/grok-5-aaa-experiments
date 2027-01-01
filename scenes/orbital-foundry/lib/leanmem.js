const G = globalThis;
export function leanMem() {
  const S = (G.__lean = { ran: [], mb: 0, errors: [] });
  const list = (G.__leanMem || []).splice(0);
  if (G.__cfg?.keepLean || G.__cfg?.keepSpent || G.__l1rec) return S;
  let n = 0;
  for (const [what, f] of list) {
    try {
      n += +f() || 0;
      if (!S.ran.includes(what)) S.ran.push(what);
    } catch (e) {
      S.errors.push(what + ': ' + (e?.message || e));
    }
  }
  S.mb = Math.round(n / 1048576);
  return S;
}

const ROOT = new URL('.', import.meta.url).href;
const kit = () => (G.__streamRegs?.[ROOT] || G.__streamReg)?.kit;
const gone = new Map();
let keep = false;
export function leanTexBefore(M, ctx) {
  const R = kit();
  keep = !!{
    ...(R?.opts || {}),
    ...(ctx?.config?.tex || {}),
    ...(G.__cfg?.config?.tex || {}),
    ...(G.__cfg?.tex || {}),
  }['keep' + 'Data'];
  if (!gone.size || !M?.wgsl || !M.layoutEntries || !ctx?.device || M.__texkit) return;
  for (const [e, again] of gone) {
    e.pending = Promise.resolve().then(again);
    e.pending.catch(() => {});
  }
  gone.clear();
}
(G.__leanMem ||= []).push([
  'texels',
  () => {
    const R = kit(),
      st = R?.live;
    if (!G.__leanTex?.length || !st?.streamed || keep) return 0;
    st.streamed.then(
      () => {
        if (st.dead || R.live !== st || !R.sealed) return;
        for (const [set, k, how] of G.__leanTex)
          try {
            const e = R.sets.get(set)?.maps.get(k);
            if (!e || e.pending || e.bake || e.file || !ArrayBuffer.isView(e.data)) continue;
            const again = how(e.data);
            if (!again) continue;
            G.__lean.mb += Math.round(e.data.byteLength / 1048576);
            globalThis.__mf?.((set === 'fabric' || set === 'x13fabric') && e.data);
            e.data = null;
            gone.set(e, again);
            for (const m of st.maps || [])
              if (m.set === set && m.name === k && m.spec) {
                const c = m.spec;
                c.data = null;
              }
          } catch (err) {
            G.__lean.errors.push('texels ' + set + ': ' + (err?.message || err));
          }
      },
      () => {},
    );
    return 0;
  },
]);
