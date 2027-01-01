import { ALL } from './registry.js';
export const STEPS = ['skipempty', 'skiptaps', 'noise2', 'rayorder'].map((name) => ({ name, run: ALL[name] }));
