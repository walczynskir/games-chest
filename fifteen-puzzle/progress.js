import { variants } from './engine.js';
import { validId } from './session.js';

export function validResults(results) {
  return results && typeof results === 'object' && !Array.isArray(results) &&
    Object.entries(results).every(([id, entry]) => validId(id) && variants.includes(entry?.variant)
      && (!Object.hasOwn(entry, 'ms') || (entry.moves !== null && Number.isSafeInteger(entry.ms) && entry.ms >= 0))
      && (entry.moves === null || (Number.isSafeInteger(entry.moves) && entry.moves > 0)));
}

export function mergeProgress(local, incoming) {
  for (const [id, result] of Object.entries(incoming.results)) local.results[id] ??= result;
  local.unlocked = [...new Set([...local.unlocked, ...incoming.unlocked])];
}

export function updateRewards(progress) {
  const results = Object.values(progress.results);
  const best = {}, fastest = {};
  let wins = 0;
  for (const { variant, moves, ms } of results) {
    if (moves === null) continue;
    wins++;
    if (ms != null) fastest[variant] = Math.min(fastest[variant] ?? Infinity, ms);
    best[variant] = Math.min(best[variant] ?? Infinity, moves);
  }
  const count = Object.keys(best).length;
  const victories = goal => ({ goal, count: wins, label: 'wins' });
  const variety = goal => ({ goal, count, label: 'solvedVariants' });
  const rewards = {
    garden: victories(1), tropics: variety(2), beach: victories(5),
    'orange-grove': variety(4), copper: victories(10), 'starry-sky': variety(7),
  };
  progress.unlocked = Object.keys(rewards).filter(id =>
    progress.unlocked.includes(id) || rewards[id].count >= rewards[id].goal);
  return { wins, losses: results.length - wins, best, fastest, count, rewards };
}
