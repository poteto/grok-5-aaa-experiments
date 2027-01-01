const keyOf = (r) => {
  const L = r.env.sunDir,
    O = r.objects;
  let sig = O.length;
  for (let i = 0; i < O.length; i++) {
    const o = O[i];
    if (o.castShadow && o.visible && !o.dynamic) sig = (sig * 31 + i + 1) % 2147483647;
  }
  return `${L[0]},${L[1]},${L[2]},${sig}`;
};

function guard({ r, engine }) {
  const S = r?.lod;
  if (!S || typeof S.fast !== 'function' || S.atelierKept) return;
  S.atelierKept = true;
  const fast = S.fast;
  S.fast = async (...a) => {
    let held = false,
      n = 0;
    try {
      n = r.objects.length;
      held = !r.shadowDirty && r._shadowKey === keyOf(r);
    } catch {
      held = false;
    }
    const out = await fast(...a);
    try {
      const O = r.objects;
      if (held && !r.shadowDirty && O.length > n && O.slice(n).every((o) => !o.castShadow)) {
        r._shadowKey = keyOf(r);
        engine?.loadLog?.push(`atelier: sun shadows kept across ${O.length - n} held copies`);
      }
    } catch (e) {
      console.warn('atelier shadows: ' + e);
    }
    return out;
  };
}

export function keepShadows(K) {
  const E = K?.engine;
  if (!E || E.atelierKept) return;
  E.atelierKept = true;
  (E.dlodJobs ||= []).push({ team: 'atelier', part: K.part || 'shadows', run: guard });
}
