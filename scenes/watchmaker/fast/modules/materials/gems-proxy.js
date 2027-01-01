const DEF_JEWEL = {
  type: 'hole',
  rOut: 0.5,
  rHole: 0.08,
  thick: 0.3,
  top: 0,
  sink: 0.55,
  sinkDepth: 0.45,
  chamfer: 0.03,
  chamferBottom: 0.02,
  dome: 0,
  bottomRise: 0.15,
  center: [0, 0, 0],
  axis: 'y',
};
export function jewelProxy(spec = {}) {
  const s = { ...DEF_JEWEL, ...spec };
  if (s.type === 'cap') {
    s.rHole = 0;
    s.sink = 0;
  }
  const top = s.top,
    bot = s.top - s.thick;
  const rSink = s.sink > 0 ? Math.max(s.rOut * s.sink, s.rHole * 1.5) : 0;
  const sinkD = rSink > 0 ? s.thick * s.sinkDepth : 0;
  let sinkC = 0,
    sinkR = 0;
  if (rSink > 0) {
    const y1 = top,
      y2 = top - sinkD;
    sinkC = (rSink * rSink - s.rHole * s.rHole + y1 * y1 - y2 * y2) / (2 * (y1 - y2));
    sinkR = Math.hypot(rSink, y1 - sinkC);
  }
  let domeC = 0,
    domeR = 0;
  const rDomeEdge = s.rOut - s.chamfer;
  if (s.dome > 0) {
    domeR = (rDomeEdge * rDomeEdge + s.dome * s.dome) / (2 * s.dome);
    domeC = top + s.dome - domeR;
  }
  const rise = s.rHole > 0 ? s.thick * s.bottomRise : 0;
  const rRelief = s.rHole > 0 ? s.rHole + (s.rOut - s.rHole) * 0.25 : 0;
  return {
    kind: 'jewel',
    type: s.type,
    center: s.center,
    axis: s.axis,
    rOut: s.rOut,
    rHole: s.rHole,
    top,
    bot,
    thick: s.thick,
    chamfer: s.chamfer,
    chamferBottom: s.chamferBottom,
    rSink,
    sinkD,
    sinkC,
    sinkR,
    dome: s.dome,
    domeC,
    domeR,
    rise,
    rRelief,
  };
}
export function seatProxy(spec = {}) {
  const kind = spec.kind || 'sink';
  const rSeat = spec.rSeat ?? spec.rJewel ?? 0.5;
  const out = {
    kind,
    rSeat,
    yWallTop: spec.yWallTop ?? 0,
    yWallBot: spec.yWallBot ?? -0.3,
    rBore: spec.rBore ?? rSeat * 0.6,
    yFloor: spec.yFloor ?? -1.2,
    rSinkTop: spec.rSinkTop ?? rSeat + 0.4,
    ySinkTop: spec.ySinkTop ?? 0.25,
    metal: spec.metal || (kind === 'chaton' ? 'gold' : 'brass'),
    pivotR: spec.pivotR ?? 0,
    pivotTop: spec.pivotTop ?? 0,
    floorMetal: spec.floorMetal || 'steel',
    bowl: spec.bowl ?? 0,
  };
  return out;
}
export function boxProxy({ half = [0.5, 0.12, 0.14], angle = 0.45, center = [0, 0, 0], rotY = 0, bevel = 0.01 } = {}) {
  return { kind: 'box', half, angle, center, rotY, bevel };
}
export function lensProxy({ r = 12, R1 = 30, R2 = 30, edge = 1.2, center = [0, 0, 0], axis = 'y' } = {}) {
  const sag = (R) => (R > 1e5 ? 0 : R - Math.sqrt(R * R - r * r));
  const s1 = sag(R1),
    s2 = sag(R2);
  const tc = s1 + s2 + edge;
  return {
    kind: 'lens',
    r,
    R1,
    R2,
    edge,
    tc,
    yTop: tc / 2,
    yBot: -tc / 2,
    c1: tc / 2 - R1,
    c2: -tc / 2 + R2,
    center,
    axis,
  };
}
