//
export function chasmAirFinish(eng, h) {
  if (!h || !eng.params?.watch) return h;
  const K = eng.xAir.K;
  return {
    ...h,
    finalUniform(u, info) {
      h.finalUniform?.(u, info);
      if (u.length < 20 || info.clean || u[5] <= 0 || (!K.caEv && !K.caCon)) return;
      const w = (K.caOn ?? 0) * Math.min(1, Math.max(0, (info.fr.t - 15.9) / 0.1));
      if (w <= 0) return;
      u[2] *= 1 + K.caEv * w;
      u[11] *= 1 + K.caCon * w;
    },
  };
}
