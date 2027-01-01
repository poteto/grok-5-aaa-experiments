const report = (engine, s) => {
  engine.hrCanopy = s;
  engine.loadLog?.push(`hrCanopy: ${s.leaves} leaves, ${s.woodTris} wood tris, grown in ${s.ms} ms`);
};

export default {
  late(parts, { engine }) {
    const recs = engine.canopyRecs;
    if (!recs) return parts;
    let out = parts;
    for (let i = 0; i < recs.length; i++) {
      if (recs[i].hrStats) report(engine, recs[i].hrStats);
      const x = recs[i].hrExtra;
      if (!x) continue;
      delete recs[i].hrExtra;
      if (x.wood)
        out = out.concat([{ name: 'hrExtra-wood', mat: 'bark', geometry: x.wood, gen: 'hrCanopy', hrPlantSkip: true }]);
      report(engine, x.stats);
      if (!recs[i].leaves.length) {
        recs.splice(i, 1);
        i--;
      }
    }
    return out;
  },
  async last(parts, { engine }) {
    if (!engine?.hrFol?.on?.length || !engine.canopyRecs) return parts;
    const { settleGuests } = await import('./guests.js');
    return settleGuests(parts, engine);
  },
};
