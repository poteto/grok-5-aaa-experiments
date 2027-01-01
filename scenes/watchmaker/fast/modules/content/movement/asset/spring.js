const TAU = Math.PI * 2;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function makeSpring({
  r0,
  pitch,
  turns,
  rEnd,
  h,
  rise,
  studAng,
  thick,
  height,
  perTurn,
  draw = [thick, height],
  uvTurn,
  style,
}) {
  const Phi = turns * TAU,
    b = pitch / TAU,
    L = r0 * Phi + (b * Phi * Phi) / 2;
  const rOut = r0 + b * Phi;
  const ocSpan = (250 * Math.PI) / 180;
  const startAng = studAng - ocSpan;
  const nb = Math.round(turns * perTurn),
    no = Math.round(perTurn * (uvTurn ? 1.1 : 0.8));
  const n = nb + no;
  const S = new Float64Array(nb + 1);
  const q0 = r0 ** 1.5,
    q1 = rOut ** 1.5;
  for (let i = 0; i <= nb; i++) {
    const w = i / nb,
      ph = uvTurn && i < nb ? ((q0 + (q1 - q0) * w) ** (2 / 3) - r0) / b : (Phi * i) / nb;
    S[i] = r0 * ph + (b * ph * ph) / 2;
  }
  const cx = new Float64Array(n + 1),
    cy = new Float64Array(n + 1),
    ch = new Float64Array(n + 1);
  const V = 8;
  const nv = (n + 1) * V;
  const positions = new Float32Array(nv * 3),
    normals = new Float32Array(nv * 3),
    uvs = new Float32Array(nv * 2),
    tangents = new Float32Array(nv * 4),
    masks = new Float32Array(nv * 4);
  const indices = new Uint32Array(n * 4 * 6);
  let k = 0;
  for (let i = 0; i <= n; i++)
    for (let f = 0; f < 4; f++) {
      const a = i * V + f * 2;
      uvs[a * 2] = uvs[a * 2 + 2] = i * 0.3;
      if (uvTurn)
        uvs[a * 2] = uvs[a * 2 + 2] =
          0.3 * uvTurn * (i <= nb ? (-r0 + Math.sqrt(r0 * r0 + 2 * b * S[i])) / b / TAU : turns + (i - nb) / perTurn);
      uvs[a * 2 + 1] = 0;
      uvs[a * 2 + 3] = height;
      tangents[a * 4 + 3] = tangents[a * 4 + 7] = 1;
      if (i < n) {
        indices.set([a, a + V, a + V + 1, a, a + V + 1, a + 1], k);
        k += 6;
      }
    }
  const mesh = { positions, normals, uvs, tangents, masks, indices, dynamic: true, version: 0 };
  let last = '';
  function update(theta, cone, lx, ly) {
    const key = theta.toFixed(5) + cone.toFixed(5) + lx.toFixed(5) + ly.toFixed(5);
    if (key === last) return;
    last = key;
    const P2 = Phi - theta,
      b2 = (2 * (L - r0 * P2)) / (P2 * P2);
    for (let i = 0; i <= nb; i++) {
      const s = S[i],
        ph = (-r0 + Math.sqrt(r0 * r0 + 2 * b2 * s)) / b2;
      const r = r0 + b2 * ph,
        a = startAng + ph + theta - Phi;
      const w = 1 - ph / P2;
      const wl = w * w * (3 - 2 * w) * 0.5 + w * 0.5;
      cx[i] = r * Math.cos(a) + lx * wl;
      cy[i] = r * Math.sin(a) + ly * wl;
      ch[i] = h - cone * (style ? 0.5 * w * w + 0.5 * w * w * w : 0.4 * w + 0.6 * w * w * (3 - 2 * w));
    }
    const rE = r0 + b2 * P2;
    for (let j = 1; j <= no; j++) {
      const u = j / no;
      const su = ss(0.08, 0.62, u);
      const r = rE + (rEnd - rE) * su;
      const a = startAng + ocSpan * u + 0.0 * theta;
      const i = nb + j;
      cx[i] = r * Math.cos(a);
      cy[i] = r * Math.sin(a);
      ch[i] = h + rise * ss(0, 0.16, u);
    }
    const ht = draw[0] / 2,
      hh0 = draw[1] / 2,
      kc = Math.min(1, Math.max(0, cone / 1.2));
    for (let i = 0; i <= n; i++) {
      const p = Math.max(0, i - 1),
        q = Math.min(n, i + 1);
      let tx = cx[q] - cx[p],
        ty = cy[q] - cy[p];
      const l = Math.hypot(tx, ty);
      tx /= l;
      ty /= l;
      const nx = ty,
        ny = -tx;
      let o = i * V * 3,
        ot = i * V * 4;
      const put = (s, z, ax, ay, az) => {
        positions[o] = cx[i] + nx * s;
        positions[o + 1] = ch[i] + z;
        positions[o + 2] = -(cy[i] + ny * s);
        normals[o] = ax;
        normals[o + 1] = az;
        normals[o + 2] = -ay;
        tangents[ot] = tx;
        tangents[ot + 1] = 0;
        tangents[ot + 2] = -ty;
        o += 3;
        ot += 4;
      };
      if (style) {
        const w = i <= nb ? Math.min(1, Math.max(0, 1 - (Math.hypot(cx[i], cy[i]) - r0) / (rE - r0))) : 0;
        const hh = hh0 * (1 - (0.35 + 0.15 * kc) * Math.sqrt(Math.sin(Math.PI * w)));
        put(ht, -hh, nx * 0.98, ny * 0.98, 0.2);
        put(ht, hh, nx * 0.6, ny * 0.6, 0.8);
        put(ht, hh, nx * 0.4, ny * 0.4, 0.92);
        put(-ht, hh, -nx * 0.4, -ny * 0.4, 0.92);
        put(-ht, hh, -nx * 0.707, -ny * 0.707, 0.707);
        put(-ht, -hh, -nx * 0.98, -ny * 0.98, 0.2);
        put(-ht, -hh, -nx * 0.978, -ny * 0.978, 0.21);
        put(ht, -hh, nx * 0.988, ny * 0.988, 0.156);
        continue;
      }
      const hh = hh0;
      put(ht, -hh, nx * 0.94, ny * 0.94, -0.34);
      put(ht, hh, nx * 0.94, ny * 0.94, 0.34);
      put(ht, hh, nx * 0.4, ny * 0.4, 0.92);
      put(-ht, hh, -nx * 0.4, -ny * 0.4, 0.92);
      put(-ht, hh, -nx * 0.94, -ny * 0.94, 0.34);
      put(-ht, -hh, -nx * 0.94, -ny * 0.94, -0.34);
      put(-ht, -hh, -nx, -ny, -0.9);
      put(ht, -hh, nx, ny, -0.9);
    }
    mesh.version++;
  }
  update(0, 0, 0, 0);
  const rest = { cx: cx.slice(), cy: cy.slice(), ch: ch.slice(), s: new Float64Array(n + 1) };
  for (let i = 1; i <= n; i++)
    rest.s[i] = rest.s[i - 1] + Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1], ch[i] - ch[i - 1]);
  const length = rest.s[n];
  function centreLine(s, out = [0, 0, 0]) {
    const q = Math.min(1, Math.max(0, s)) * length;
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rest.s[mid] <= q) lo = mid;
      else hi = mid;
    }
    const u = (q - rest.s[lo]) / (rest.s[hi] - rest.s[lo] || 1),
      f = (A) => A[lo] + (A[hi] - A[lo]) * u;
    out[0] = f(rest.cx);
    out[1] = f(rest.ch);
    out[2] = -f(rest.cy);
    return out;
  }
  return {
    mesh,
    update,
    rOut,
    startAng,
    studAng,
    L,
    length,
    centreLine,
    spec: { r0, pitch, turns, rEnd, h, rise, thick, height, draw },
  };
}
