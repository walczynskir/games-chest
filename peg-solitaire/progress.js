import { validVariant } from './engine.js';

// Old saves contain the result but no board or reason for a loss.
export function validFinishes({ results, finishes }) {
  return finishes === undefined || (finishes !== null && typeof finishes === 'object' &&
    !Array.isArray(finishes) && Object.entries(finishes).every(([id, board]) =>
      Object.hasOwn(results, id) && validVariant(board)));
}

// A recorded win alone cannot distinguish a custom pattern from a single peg.
export function creditSinglePegWin(progress, game, remaining) {
  if (remaining !== 1 || progress.results[game.id] !== 'won') return;
  const theme = game.variant === 'english' ? 'copper' : 'starry-sky';
  if (!progress.unlocked.includes(theme)) progress.unlocked.push(theme);
}

export function record(progress, game, result, remaining) {
  if (!result || progress.results[game.id]) return;
  const interrupted = result === 'interrupted';
  progress.results[game.id] = interrupted ? 'lost' : result;
  if (!interrupted) progress.finishes[game.id] = game.variant;
  creditSinglePegWin(progress, game, remaining);
}

export function mergeProgress(local, incoming) {
  for (const [id, result] of Object.entries(incoming.results)) {
    local.results[id] ??= result;
    if (local.results[id] === result && incoming.finishes?.[id]) {
      local.finishes[id] ??= incoming.finishes[id];
    }
  }
  local.unlocked = [...new Set([...local.unlocked, ...incoming.unlocked])];
}

export function updateRewards(progress) {
  let completed = 0, wins = 0, losses = 0;
  for (const [id, result] of Object.entries(progress.results)) {
    const board = progress.finishes[id];
    if (result === 'won') wins++;
    else losses++;
    // A legacy win always proves completion. A legacy loss could be a restart.
    if (board || result === 'won') completed++;
  }
  const games = goal => ({ goal, count: completed, label: 'attempts' });
  const victory = (theme, label) => ({ goal: 1, count: Number(progress.unlocked.includes(theme)), label });
  const rewards = {
    garden: games(1),
    tropics: games(3),
    beach: games(5),
    'orange-grove': games(10),
    copper: victory('copper', 'englishWin'),
    'starry-sky': victory('starry-sky', 'frenchWin'),
  };
  progress.unlocked = Object.keys(rewards).filter(id =>
    progress.unlocked.includes(id) || rewards[id].count >= rewards[id].goal);
  return { completed, wins, losses, rewards };
}
