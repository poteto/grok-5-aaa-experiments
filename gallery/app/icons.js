const P = {
  back: '<path d="M12.5 4.5 7 10l5.5 5.5"/>',
  chevronDown: '<path d="m5.5 8 4.5 4.5L14.5 8"/>',
  play: '<path d="M6.5 4.2v11.6a.6.6 0 0 0 .9.5l9.3-5.8a.6.6 0 0 0 0-1L7.4 3.7a.6.6 0 0 0-.9.5Z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="5" y="4" width="3.4" height="12" rx="1" fill="currentColor" stroke="none"/><rect x="11.6" y="4" width="3.4" height="12" rx="1" fill="currentColor" stroke="none"/>',
  stepBack: '<path d="M6 5v10"/><path d="M15 5.5 9 10l6 4.5Z" fill="currentColor"/>',
  stepFwd: '<path d="M14 5v10"/><path d="m5 5.5 6 4.5-6 4.5Z" fill="currentColor"/>',
  orbit:
    '<ellipse cx="10" cy="10" rx="7.5" ry="3.5"/><circle cx="10" cy="10" r="1.8" fill="currentColor" stroke="none"/><path d="M15.5 4.5 17 7l-2.8.4"/>',
  path: '<path d="M3 15c3 0 3-10 7-10s4 10 7 10"/><circle cx="3" cy="15" r="1.3" fill="currentColor"/><circle cx="17" cy="15" r="1.3" fill="currentColor"/>',
  reset: '<path d="M4 10a6 6 0 1 0 1.8-4.3"/><path d="M4 3.5V7h3.5"/>',
  info: '<circle cx="10" cy="10" r="7"/><path d="M10 9v4.5"/><circle cx="10" cy="6.3" r=".6" fill="currentColor"/>',
  close: '<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>',
  expand: '<path d="M3.5 7.5v-4h4M16.5 7.5v-4h-4M3.5 12.5v4h4M16.5 12.5v4h-4"/>',
  shrink: '<path d="M7.5 3.5v4h-4M12.5 3.5v4h4M7.5 16.5v-4h-4M12.5 16.5v-4h4"/>',
  check: '<path d="m4.5 10.5 3.5 3.5 7.5-8"/>',
  loop: '<path d="M4 9V8a3 3 0 0 1 3-3h9"/><path d="m13 2 3 3-3 3"/><path d="M16 11v1a3 3 0 0 1-3 3H4"/><path d="m7 18-3-3 3-3"/>',
  snapshot:
    '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h2l1.2-1.8h4.6L13.5 6h2A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5Z"/><circle cx="10" cy="10.8" r="2.8"/>',
  sliders: '<path d="M4 6h7M15 6h1M4 14h1M9 14h7"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/>',
  film: '<rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="m8.5 7.5 4 2.5-4 2.5Z" fill="currentColor"/>',
  copy: '<rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7"/>',
  layers: '<path d="m10 3 7 3.8-7 3.8-7-3.8Z"/><path d="m3 10.2 7 3.8 7-3.8"/><path d="m3 13.4 7 3.8 7-3.8"/>',
  live: '<circle cx="10" cy="10" r="2.4" fill="currentColor" stroke="none"/><path d="M5.6 5.8a6 6 0 0 0 0 8.4M14.4 5.8a6 6 0 0 1 0 8.4"/>',
};

export function icon(name, size = 20) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
