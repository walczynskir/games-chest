import { full, play, outcome, validTarget } from './engine.js';
import { createUndoHistory } from './vendor/games-chest-ui/shared-undo-redo.js';

export function newMatch(target) {
  return { id: crypto.randomUUID(), target, moves: [], started: false, history: createUndoHistory() };
}

function replay(moves, target) {
  if (!Array.isArray(moves) || moves.length > 36) return null;
  let pegs = full;
  for (const move of moves) {
    if (!Array.isArray(move) || move.length !== 2 || outcome(pegs, target)) return null;
    pegs = play(pegs, ...move);
    if (!pegs) return null;
  }
  return pegs;
}

export const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
export function resume(data, target) {
  if (!validId(data?.id) || !validTarget(data.target) || !replay(data.moves, data.target)) return newMatch(target);
  const history = createUndoHistory(data.history);
  const { past, future } = history.save();
  if (![...past, ...future].every(m => replay(m, data.target))) history.clear();
  return { ...data, history, started: Boolean(data.started || data.moves.length || history.canRedo) };
}

export const position = game => replay(game.moves, game.target);
export function act(game, from, to) {
  const pegs = position(game);
  if (outcome(pegs, game.target) || !play(pegs, from, to)) return false;
  game.history.remember(game.moves);
  game.started = true;
  game.moves = game.moves.concat([[from, to]]);
  return true;
}
