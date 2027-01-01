//
//
//
export const FLAP = { carrier: 2, origin: [-8.75, 3.1, 1.08], u: [-1.8, 0, 0], v: [0, -1.6, 0] };
//
export const FLAP_TONE = [0.135, 0.1, 0.07];

/*                                           */
export const fitsFlap = (S) =>
  !!(
    S &&
    (S.carrier ?? 2) === 2 &&
    S.origin &&
    S.u &&
    S.v &&
    S.u[0] < -0.3 &&
    S.v[1] < -0.3 &&
    Math.abs(S.u[1]) + Math.abs(S.v[0]) < 0.2 &&
    Math.abs(S.origin[2] - 1.08) < 0.1 &&
    S.origin[0] < -6.8 &&
    S.origin[0] + S.u[0] > -11.3 &&
    S.origin[1] > 2.4 &&
    S.origin[1] < 3.5
  );

/*                                                                                                         
                                                                                                          
                                          */
export function flapShape(S = FLAP) {
  if (!fitsFlap(S)) S = FLAP;
  let top = 1,
    lead = 0.35;
  if (Array.isArray(S.pins) && S.nu > 1 && S.nv > 1 && Array.isArray(S.pins[0])) {
    const [gu, gv] = S.pinGrid || [S.nu, S.nv];
    top = Math.max(0, ...S.pins.filter((p) => p[1] === 0).map((p) => p[0])) / (gu - 1);
    lead = Math.max(0, ...S.pins.filter((p) => p[0] === 0).map((p) => p[1])) / (gv - 1);
  } else if (S.freeCorner !== undefined) top = lead = Math.max(0.1, 1 - S.freeCorner);
  const [x, y, z] = S.origin;
  const q = (x) => Math.round(x * 20) / 20;
  top = q(top);
  lead = q(lead);
  return {
    xa: +(x + S.u[0]).toFixed(3),
    xb: +x.toFixed(3),
    y0: +(y + S.v[1]).toFixed(3),
    y1: +y.toFixed(3),
    z: +z.toFixed(3),
    top: +top.toFixed(3),
    lead: +lead.toFixed(3),
  };
}

/*
 */
export function flapBodies(o = flapShape()) {
  const r3 = (v) => Math.round(v * 1000) / 1000,
    V = (x, y, z) => [r3(x), r3(y), r3(z)];
  const W = o.xb - o.xa,
    H = o.y1 - o.y0,
    k = r3(Math.min(1.1, W / 1.8, H / 1.6));
  const X = (u) => o.xb - (u / 1.8) * W,
    Y = (v) => o.y1 - (v / 1.6) * H;
  const box = (c, h) => ({ center: V(...c), half: V(...h) });
  const radius = r3(0.37 * k),
    cz = o.z + 0.02 * k,
    cy = Y(0.9),
    open = r3(o.xa - 0.55 * k);
  const drum = { a: V(X(2.0), cy, cz), b: V(X(0.5), cy, cz), radius };
  const bot = 1.27,
    top = cy - radius + 0.082 * k;
  const bearer = box(
    [(drum.a[0] + drum.b[0]) / 2, (bot + top) / 2, o.z - 0.155 * k],
    [(drum.b[0] - drum.a[0]) / 2, (top - bot) / 2, 0.275 * k],
  );
  const post = box([open - 0.14, (bot + o.y1) / 2, o.z - 0.13], [0.1, (o.y1 - bot) / 2, 0.11]);
  return { face: r3(cz + radius), wall: r3(o.z - 0.1), k, open, drum, bearer, post, colliders: [drum, bearer, post] };
}
