import { computeDisplayScore, rankCandidates } from './scoring.js';

describe('computeDisplayScore', () => {
  it('returns the base score when there is no selection history', () => {
    expect(computeDisplayScore(3, [])).toBe(3);
  });

  it('adds weighted user, area, region and global scores', () => {
    const score = computeDisplayScore(2, [
      { scope: 'user', score: 2 },
      { scope: 'area', score: 4 },
      { scope: 'region', score: 4 },
      { scope: 'global', score: 10 },
    ]);
    expect(score).toBe(2 + 2 + 2 + 1 + 1);
  });
});

describe('rankCandidates', () => {
  const candidates = [
    { key: 'a', baseScore: 5 },
    { key: 'b', baseScore: 3 },
    { key: 'c', baseScore: 3 },
    { key: 'd', baseScore: 1 },
  ];

  it('orders by base score and keeps input order on ties', () => {
    const ranked = rankCandidates(candidates, new Map(), 3);
    expect(ranked.map((c) => c.key)).toEqual(['a', 'b', 'c']);
  });

  it('promotes recommendations the user picked before', () => {
    const scores = new Map([['d', [{ scope: 'user' as const, score: 5 }]]]);
    const ranked = rankCandidates(candidates, scores, 2);
    expect(ranked.map((c) => [c.key, c.displayScore])).toEqual([
      ['d', 6],
      ['a', 5],
    ]);
  });
});
