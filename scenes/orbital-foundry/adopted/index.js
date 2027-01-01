// Adopted shots (lib/adopt.js). One line per package: name: () => import('./name/shot.js'),
export const SHOTS = {
  wide: () => import('./wide/shot.js'),
  lock: () => import('./lock/shot.js'),
  work: () => import('./work/shot.js'),
  close: () => import('./close/shot.js'),
  'work-2': () => import('./work-2/shot.js'),
};
