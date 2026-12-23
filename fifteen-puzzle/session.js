import { boards, variants, shuffle, slide, solved } from './engine.js';
import { createUndoHistory } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.15.0-85c30b876e3b';

export const validId = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

export function restore(data) {
  const { id, variant, path, moves, cursor } = data ?? {};
  if (!validId(id) || !variants.includes(variant) || !Array.isArray(path) ||
      !Array.isArray(moves) || !Number.isInteger(cursor) || cursor < 0 || cursor > moves.length) return;
  const tiles = boards[variant].goal.slice();
  if (!path.every(i => slide(variant, tiles, i)) || solved(variant, tiles)) return;
  const history = createUndoHistory(null, Infinity);
  let current;
  for (const [i, step] of moves.entries()) {
    if (i === cursor) current = tiles.slice();
    if (solved(variant, tiles) || step?.to !== tiles.indexOf(null) ||
        step.tile !== tiles[step.from] || !slide(variant, tiles, step.from)) return;
    history.remember(i);
  }
  for (let i = moves.length; i > cursor; i--) history.undo(i);
  return { id, variant, path, moves, cursor, tiles: current ?? tiles, history };
}

export function newMatch(variant) {
  return restore({ id: crypto.randomUUID(), variant, path: shuffle(variant), moves: [], cursor: 0 });
}

export function snapshot({ id, variant, path, moves, cursor }) {
  return { id, variant, path, moves, cursor };
}

export function act(game, from) {
  const { variant, tiles, cursor } = game;
  const step = { from, to: tiles.indexOf(null), tile: tiles[from] };
  if (solved(variant, tiles) || !slide(variant, tiles, from)) return false;
  game.history.remember(cursor);
  game.moves.splice(cursor, Infinity, step);
  game.cursor++;
  return true;
}

export function navigate(game, action) {
  const cursor = game.history[action](game.cursor);
  if (cursor === undefined) return false;
  const step = game.moves[Math.min(cursor, game.cursor)];
  game.cursor = cursor;
  return slide(game.variant, game.tiles, action === 'undo' ? step.to : step.from);
}
