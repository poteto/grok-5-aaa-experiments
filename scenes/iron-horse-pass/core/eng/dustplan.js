const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, u) => a + (b - a) * u,
  r2 = (x) => Math.round(x * 100) / 100;
const MID = 7.4;
export const dustNeeded = (L) => {
  const q = L.SPANS?.[0],
    on = L.EVENTS?.front_on_truss;
  return !!(q && L.TRESTLE && L.trainTimeAt && Number.isFinite(on) && Math.abs(L.trainTimeAt(q.s0) - on) > 0.6);
};
export function dustPlan(L, o = {}) {
  const E = L.EVENTS || {},
    tAt = L.trainTimeAt,
    sAt = L.trainFrontS,
    D = L.DURATION || 35;
  const ta = o.ta ?? L.TRESTLE.sStart,
    q = o.span || L.SPANS[0],
    W = E.second_cock_clearing || [16.2, 18];
  const bentDrop = o.bentDrop ?? 2.0,
    bentLat = o.bentLat ?? 2.1,
    chordDrop = o.chordDrop ?? 2.3,
    chordLat = o.chordLat ?? 3.6;
  const at = (s, l, u) => L.trackAt(s, l, u).map(r2);
  let a = clamp(tAt(ta + 3.5) - 0.15, W[0], W[0] + 0.9),
    b = clamp(Math.max(W[1], a + 1.25), a + 0.6, Math.max(a + 0.6, W[1] + 0.5));
  if (o.deckWindow) [a, b] = o.deckWindow;
  const rel = [];
  const add = (where, i, t, lat, drop, length, life, strength, span) => {
    const s = r2(sAt(t) - MID);
    rel.push({
      name: where + i,
      where,
      s,
      lat: r2(lat),
      drop: r2(drop),
      t: r2(t),
      length: r2(length),
      life: r2(life),
      strength: r2(strength),
      span: r2(span),
      position: at(s, lat, -drop),
    });
  };
  const b0 = b + 0.35;
  [
    [0, 0.95],
    [0.6, 0.6],
    [0.95, 1.15],
    [1.5, 0.8],
  ].forEach(([dt, g], i) => {
    const t = b0 + dt,
      s = sAt(t) - MID;
    if (s > ta + 1 && s < q.s0 - 1 && (!o.room || o.room(s, bentLat) > bentDrop + 3))
      add('bent', i, t, bentLat, bentDrop, 0.7 * (0.6 + 0.6 * g), 1.5 * (0.85 + 0.25 * g), g, 0.9 * (0.5 + 0.6 * g));
  });
  const c0 = tAt(q.s0 + 2.8 + MID),
    c1 = Math.min(D - 1.2, tAt(q.s1 - 2 + MID), c0 + 3.0);
  if (c1 - c0 > 0.8)
    [
      [0, 0.9],
      [0.16, 0.5],
      [0.3, 0.75],
      [0.5, 1],
      [0.62, 0.5],
      [0.8, 0.95],
      [1, 0.7],
    ].forEach(([u, g], i) =>
      add(
        'chord',
        i,
        mix(c0, c1, u),
        chordLat,
        chordDrop,
        mix(0.9, 2.0, g),
        mix(2.2, 2.75, g),
        mix(0.6, 1.5, g),
        mix(1.2, 3.6, g),
      ),
    );
  const track = (t0, t1, f) =>
    Array.from({ length: 7 }, (_, i) => {
      const t = r2(mix(t0, t1, i / 6));
      return [t, ...f(t)];
    });
  const cam = (t0, t1, [p0, q0, p1, q1, fovY]) => {
    const k = (t, v) => at(sAt(t) + v[0], v[1], v[2]);
    return { position: k(t0, p0), target: k(t0, q0), endPosition: k(t1, p1), endTarget: k(t1, q1), fovY };
  };
  const d0 = r2(Math.max(0, a)),
    d1 = r2(Math.min(D - 0.05, b0 + 2.3));
  const deck = {
    start: d0,
    end: d1,
    camera: cam(d0, d1, [[14, 24, -1], [-5, 1, -1], [4, 26, -1], [-13, 1, -2], 34]),
    focus: track(d0, d1, (t) => {
      const u = clamp((t - b - 0.2) / 0.8, 0, 1);
      return at(sAt(t) - 4.5 - 3 * u, 3 - u, 0.2 - (bentDrop + 1) * u);
    }),
  };
  const e0 = r2(c0 - 0.1),
    e1 = r2(Math.min(D - 0.05, c1 + 1.0));
  const chord =
    c1 - c0 > 0.8
      ? {
          start: e0,
          end: e1,
          camera: cam(e0, e1, [[18, 28, 4], [-9, 2, -2.5], [8, 30, 4], [-16, 2, -3], 32]),
          focus: track(e0, e1, (t) => at(sAt(Math.min(t, c1 + 0.3)) - MID - 0.5, chordLat, -chordDrop - 1.5)),
        }
      : null;
  return { rel, deck, chord };
}
export function dustInput(ctx) {
  return (desc) => {
    const L = ctx.layout;
    if (!dustNeeded(L) || desc.extraReleases?.length || desc.staging?.dust?.off) return;
    const W = ctx.works || {},
      T = W.truss || {},
      B = desc.trestle?.bents || [],
      o = {};
    if (B.length) o.ta = Math.min(...B.map((b) => b.s));
    if (Number.isFinite(T.s0) && Number.isFinite(T.s1)) o.span = T;
    const j = (desc.jets || []).find((j) => /^deck/.test(j.name || '') && Array.isArray(j.open) && j.open.length > 2);
    if (j) o.deckWindow = [j.open[1][0], j.open[j.open.length - 1][0]];
    const hang = (W.capHangers || [])
      .map((h) => {
        const [s] = L.trackProject(h.p[0], h.p[2]);
        return L.trackPos(s)[1] - h.p[1];
      })
      .filter(Number.isFinite)
      .sort((x, y) => x - y);
    const sb = -W.deck?.stringerBottom;
    if (hang.length) o.bentDrop = clamp(hang[hang.length >> 1], 0.8, 4);
    else if (sb > 0) o.bentDrop = clamp(sb + 0.6, 0.8, 4);
    const own = (desc.ledges || []).filter((l) => l.where === 'chord' && Number.isFinite(l.drop));
    if (own.length) {
      o.chordDrop = own[own.length >> 1].drop + 0.35;
      o.chordLat = Math.abs(own[0].lat ?? 3) + 0.65;
    } else if (Number.isFinite(T.top)) {
      o.chordDrop = -(T.kind === 'arch' ? T.top - 1 : (T.bottom ?? T.top - 1));
      o.chordLat = (T.halfGauge || 2.4) + 1.2;
    }
    const G = ctx.terrain?.heightAt;
    if (G)
      o.room = (s, l) => {
        const p = L.trackAt(s, l, 0);
        return p[1] - G.call(ctx.terrain, p[0], p[2]);
      };
    const P = dustPlan(L, o);
    if (!P.rel.length) return;
    desc.staging = { ...(desc.staging || {}), dust: { ...(desc.staging?.dust || {}), off: true } };
    desc.extraReleases = P.rel;
  };
}
