//
//
const COST = { corefloor: 2.5, 'trees-grove': 1.3, 'close-trees': 0.4 };
const heavy = (t) => (t >= 18.5 && t < 22.3) || (t >= 24.7 && t < 26.8);
export function cacheCosts(ctx) {
  const eng = ctx.engine;
  if (!eng || ctx.baking) return null;
  let list = null,
    was = false;
  return (t) => {
    const s = eng.swift?.shown ?? t,
      on = heavy(s);
    if (on === was && list) return;
    list ||= (eng.drawables || []).filter((d) => d.owner === 'forest' && COST[d.label] && d.cacheCost === undefined);
    was = on;
    for (const d of list) d.cacheCost = on ? COST[d.label] : undefined;
  };
}
