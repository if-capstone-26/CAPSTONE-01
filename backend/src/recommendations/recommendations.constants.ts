import { ScoreScope } from '../generated/prisma/client.js';

export const MAX_SELECTIONS_PER_RUN = 3;
export const MAX_CLUSTERS_PER_RUN = 3;
export const ITEMS_PER_CLUSTER = 3;
export const RULES_MODEL_VERSION = 'rules-v1';

export const SCORE_WEIGHTS: Record<ScoreScope, number> = {
  user: 1,
  area: 0.5,
  region: 0.25,
  global: 0.1,
};
