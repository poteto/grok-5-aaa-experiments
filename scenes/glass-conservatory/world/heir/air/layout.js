import { PLAN } from '../plan.js';

const BASE = { regions: [], falls: [], shots: {}, look: {} };

export const AIR = { ...BASE, ...(PLAN?.air || {}) };
