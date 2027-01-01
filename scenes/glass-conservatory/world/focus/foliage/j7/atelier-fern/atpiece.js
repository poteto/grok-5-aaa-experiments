export function pieces(ctx) {
  const E = ctx?.engine,
    t = { ...(E?.options?.tune || {}), ...(ctx?.fol?.tune || {}) };
  const heir = t.atheir != null ? +t.atheir !== 0 : !!E?.heir?.length;
  const names = (v) =>
    v == null || v === ''
      ? null
      : new Set(
          String(v)
            .split(',')
            .map((s) => s.trim()),
        );
  const drop = names(t.atdrop),
    keep = names(t.atkeep),
    G = E?.hrGarden || ctx?.garden;
  const list = E ? (E.atPieces ||= []) : [],
    seen = new Map();
  const note = (name, o) => {
    let r = seen.get(name);
    if (!r) {
      r = { name };
      seen.set(name, r);
      list.push(r);
    }
    return Object.assign(r, o);
  };
  return {
    heir,
    list,
    sunD: (x, y, z) => (G?.sunD ? G.sunD(x, y, z) : 9),
    clearD: (x, y, z) => (G?.clearD ? G.clearD(x, y, z) : 9),
    on(name, set = 'both') {
      const k = t['atp_' + name];
      let on = set === 'both' || (set === 'heir') === heir;
      if (keep) on = keep.has(name);
      if (drop?.has(name)) on = false;
      if (k != null) on = +k !== 0;
      note(name, { set, on });
      return on;
    },
    own(name, kind, root) {
      note(name, { kind, root: root.map((v) => +v.toFixed(2)) });
      return { hrPlant: { id: 'atelier-' + name, kind, species: name, root: root.slice() } };
    },
  };
}
