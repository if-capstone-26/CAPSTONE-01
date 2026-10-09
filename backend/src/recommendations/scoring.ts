import { ScoreScope } from '../generated/prisma/client.js';
import { SCORE_WEIGHTS } from './recommendations.constants.js';

export interface ScopedScore {
  scope: ScoreScope;
  score: number;
}

export interface Candidate {
  key: string;
  baseScore: number;
}

/** Combines a recommendation's base score with weighted selection scores from each scope. */
export function computeDisplayScore(
  baseScore: number,
  scores: ScopedScore[],
): number {
  const total = scores.reduce(
    (sum, { scope, score }) => sum + SCORE_WEIGHTS[scope] * score,
    baseScore,
  );
  return Math.round(total * 10_000) / 10_000;
}

/** Orders candidates by display score (desc), breaking ties by input order, and keeps the top `limit`. */
export function rankCandidates<T extends Candidate>(
  candidates: T[],
  scoresByKey: Map<string, ScopedScore[]>,
  limit: number,
): Array<T & { displayScore: number }> {
  return candidates
    .map((candidate, index) => ({
      ...candidate,
      index,
      displayScore: computeDisplayScore(
        candidate.baseScore,
        scoresByKey.get(candidate.key) ?? [],
      ),
    }))
    .sort((a, b) => b.displayScore - a.displayScore || a.index - b.index)
    .slice(0, limit)
    .map(({ index: _index, ...rest }) => rest as T & { displayScore: number });
}
