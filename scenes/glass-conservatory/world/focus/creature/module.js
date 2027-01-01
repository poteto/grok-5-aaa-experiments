import { buildVisit, bodyAhead } from './run.js';
export default {
  env: (engine) => bodyAhead(engine),
  build: ({ engine }) => buildVisit(engine),
  afterLoad: (engine) => engine.crt?.warm(),
};
