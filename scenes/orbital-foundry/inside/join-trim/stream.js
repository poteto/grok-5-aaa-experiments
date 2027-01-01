// Tells the streamed-texture host which shot playback opens on, so that its pages are filled at load.
// Loaded after the kit; a value the interior set itself is kept unless it lies outside the kept span.
export function firstShot(kit, from, len) {
  try {
    const set = kit?.streamConfig || globalThis.__stream?.streamConfig;
    if (typeof set !== 'function') return;
    const now = set({}) || {};
    if (now.first == null || !(now.first >= from && now.first < from + len)) set({ first: from });
  } catch {}
}
