let holder = null;
export function holdSway(h) {
  holder = h;
}

export function f10Sway(tl, shared) {
  if (!tl || !tl.shots || !tl.camera || tl.f10) return tl;
  const h = holder && (!shared || holder.shared === shared || shared.surge === holder.shared.surge) ? holder : null;
  if (!h) return tl;
  const sw = h.sway;
  const shots = tl.shots.map((s) => ({ ...s, at: (l, t) => sw(s.at(l, t), t) }));
  const byIndex = (s) => shots[s.index] || s;
  return {
    ...tl,
    f10: true,
    shots,
    plain: tl,
    shotAt: (t) => byIndex(tl.shotAt(t)),
    camera: (t) => sw(tl.camera(t), t),
    cameraNear: tl.cameraNear
      ? (t, o) => {
          const s = tl.shotAt(t),
            u = Math.min(Math.max(t + o, s.start), s.end - 1e-6);
          return sw(tl.cameraNear(t, o), u);
        }
      : undefined,
  };
}

export const PN = [10, 6, 12];
const SIG = 'fn surgeAt(p: vec3f) -> SurgeS {';
export function particleWGSL(old) {
  if (typeof old !== 'string' || !old.includes(SIG) || old.includes('surgeAtOld')) return old;
  return (
    old.replace(SIG, 'fn surgeAtOld(p: vec3f) -> SurgeS {') +
    `
fn surgeAt(p: vec3f) -> SurgeS {
  if (P.gridN.w < 0.5) { return surgeAtOld(p); }
  var s: SurgeS; s.d = vec3f(0.0); s.v = vec3f(0.0); s.mean = P.grid1.xyz;
  let n = vec3i(${PN[0]}, ${PN[1]}, ${PN[2]});
  let g = clamp((p - surge[0].xyz) / surge[1].xyz, vec3f(0.0), vec3f(n - 1) - 0.001);
  let i0 = vec3i(floor(g)); let f = g - floor(g);
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, (c >> 2) & 1);
    let ii = i0 + o; let wv = mix(1.0 - f, f, vec3f(o)); let w = wv.x * wv.y * wv.z;
    let b = 2 + ((ii.z * n.y + ii.y) * n.x + ii.x) * 2;
    s.d += surge[b].xyz * w; s.v += surge[b + 1].xyz * w;
  }
  return s;
}`
  );
}
