const PAD = 0.5;

export function ftTiers(pipes, src, make, fold) {
  if (!pipes.fine) return;
  try {
    const rich = src('rich'),
      plain = src(null);
    if (!rich.includes('fv: vec4f')) return;
    pipes.tiers = [null, pipes.fine, make('lod.coral.rich', rich, fold), make('lod.coral.plain', plain, fold)];
  } catch (e) {
    pipes.tiers = null;
    console.error('finetex left out:', e);
  }
}

export function ftTier(P, ft, b, e) {
  if (!P.fine || !ft) return 0;
  const x = Math.max(b[0] - e[0], 0, e[0] - b[3]),
    y = Math.max(b[1] - e[1], 0, e[1] - b[4]),
    z = Math.max(b[2] - e[2], 0, e[2] - b[5]);
  const d = Math.sqrt(x * x + y * y + z * z),
    near = ft.reach > 0 && d < ft.reach;
  if (!P.tiers) return near ? 1 : 0;
  const T = ft.tiers;
  const k = near ? 1 : !T || d - PAD >= T.far ? 3 : d - PAD < T.rich ? 2 : 0;
  home = T ? T.home : 3;
  return k === home ? 0 : k === 0 ? home : k;
}
let home = 0;

export function ftDraw(pass, P, draws, stats) {
  for (let i = 0; i < draws.length; i += 3) {
    const b = draws[i],
      k = !P.tiers ? b : b === 0 ? home : b === home ? 0 : b;
    pass.setPipeline(k === 0 ? P.near : k === 1 ? P.fine : P.tiers[k]);
    pass.drawIndexed(draws[i + 2], 1, draws[i + 1]);
    stats.draws++;
  }
}
