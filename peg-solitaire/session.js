import { boards, validVariant } from './engine.js';
import { createUndoHistory } from './vendor/games-chest-ui/shared-undo-redo.js';

export function newMatch({ variant, target }) {
  return { id: crypto.randomUUID(), variant, target, moves: [], started: false, history: createUndoHistory() };
}

function replay(moves, target, rules) {
  if (!Array.isArray(moves) || moves.length >= rules.full.length) return null;
  let pegs = rules.full;
  for (const move of moves) {
    if (!Array.isArray(move) || move.length !== 2 || rules.outcome(pegs, target)) return null;
    pegs = rules.play(pegs, ...move);
    if (!pegs) return null;
  }
  return pegs;
}

export const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
export function resume(data, preferences) {
  const variant = data?.variant ?? preferences.variant;
  const rules = boards[variant];
  if (!validVariant(variant) || !validId(data?.id) || !rules.validTarget(data.target) ||
      !replay(data.moves, data.target, rules)) return newMatch(preferences);
  const history = createUndoHistory(data.history);
  const { past, future } = history.save();
  if (![...past, ...future].every(m => replay(m, data.target, rules))) history.clear();
  return { ...data, variant, history, started: Boolean(data.started || data.moves.length || history.canRedo) };
}

export const position = game => replay(game.moves, game.target, boards[game.variant]);
export function act(game, from, to) {
  const rules = boards[game.variant];
  const pegs = position(game);
  if (rules.outcome(pegs, game.target) || !rules.play(pegs, from, to)) return false;
  game.history.remember(game.moves);
  game.started = true;
  game.moves = game.moves.concat([[from, to]]);
  return true;
}
