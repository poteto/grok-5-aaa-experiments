export async function withFixes(FITS) {
  try {
    const url = new URL('./assets/x13clip-hands-fits.bin', import.meta.url);
    let b;
    if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
      const fs = await import('node:' + 'fs/promises');
      b = new Uint8Array(await fs.readFile(url));
    } else {
      const r = await fetch(url);
      if (!r.ok) return FITS;
      b = new Uint8Array(await r.arrayBuffer());
    }
    if (b[0] === 0x1f && b[1] === 0x8b)
      b = new Uint8Array(
        await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
    const X = JSON.parse(new TextDecoder().decode(b));
    for (const shot in X)
      for (const key in X[shot]) {
        const old = FITS[shot]?.[key],
          fx = X[shot][key];
        if (old?.[0]?.k && old[0].k.cur.length === fx.was[0] && old[0].k.D.length === fx.was[1])
          FITS[shot][key] = [fx.fit, ...old.slice(1)];
      }
  } catch (e) {
    console.warn('[hands] refitted gloves unavailable:', e?.message || e);
  }
  return FITS;
}
