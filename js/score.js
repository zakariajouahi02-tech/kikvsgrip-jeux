import { CONFIG } from './config.js';

// 1 while elapsed <= grace, then a straight line down to 0 at the limit.
export const speedOf = (elapsed, grace, limit) => Math.max(0, Math.min(1, (limit - elapsed) / (limit - grace)));

export const questionScore = ({ correct, speed, wrong = 0 }) =>
  correct ? (CONFIG.basePart + (1 - CONFIG.basePart) * speed) * CONFIG.wrongTryFactor ** wrong : 0;

// results: one list of question scores (0 to 1) per round. Returns points per round and the total;
// the rounds always add up to the total, and a perfect show is exactly 1000.
export function tally(results, counts) {
  let sum = 0, shown = 0;
  const rounds = counts.map((n, i) => {
    sum += (results[i] ?? []).reduce((a, b) => a + b, 0) / n / counts.length;
    const upTo = Math.round(sum * CONFIG.maxScore + 1e-9);
    const points = upTo - shown;
    shown = upTo;
    return points;
  });
  return { rounds, total: shown };
}
