import { calathea, begonia } from './plants-underA-broad.js';
import { shrub } from './plants-underA-shrub.js';
import { cover, litter } from './plants-underA-ground.js';
import { cover as regrown } from '../focus/foliage/pad/cover.js';
export const CATALOG = {
  calathea: { kind: 'broad', stiff: 0.4, build: calathea },
  begonia: { kind: 'broad', stiff: 0.4, build: begonia },
  shrub: { kind: 'tree', stiff: 0.7, build: shrub },
  cover: { kind: 'grass', stiff: 0.5, build: regrown(cover) },
  litter: { kind: 'grass', stiff: 1, build: litter },
};
