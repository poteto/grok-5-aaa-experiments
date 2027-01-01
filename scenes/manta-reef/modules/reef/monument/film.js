import { chaseTimeline } from '../../wild-chase/wild-chase-camera.js';
export const FILM = {
  DURATION: 36,
  cameraAt: (t) => chaseTimeline().camera(t),
  get cuts() {
    return chaseTimeline().cuts;
  },
};
