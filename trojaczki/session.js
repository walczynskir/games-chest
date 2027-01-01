import { deal, move, shuffle, validDeck } from './engine.js?v=1.0.0';
import { createUndoHistory } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.2-02b19e0e5213';

export const validId = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

// Store the deal and a single move list. Rebuild the undo/redo cursor by replaying
// legal actions so an imported or damaged save cannot introduce duplicate cards.
export function resume(data) {
  const { id, cards, moves, cursor } = data ?? {};
  if (!validId(id) || !validDeck(cards) || !Array.isArray(moves) || moves.length > 17 ||
      !Number.isInteger(cursor) || cursor < 0 || cursor > moves.length) return newMatch();
  const state = deal(cards, data.rules);
  const history = createUndoHistory(null, Infinity);
  let current;
  for (const [i, step] of moves.entries()) {
    if (i === cursor) current = structuredClone(state);
    if (!move(state, step)) return newMatch();
    history.remember(i);
  }
  for (let i = moves.length; i > cursor; i--) history.undo(i);
  return { id, cards, moves, cursor, ...(current ?? state), history };
}

export function newMatch(rules) {
  return resume({ id: crypto.randomUUID(), cards: shuffle(), moves: [], cursor: 0, rules });
}

export function snapshot({ id, cards, moves, cursor, rules }) {
  return { id, cards, moves, cursor, rules };
}

export function act(game, picks) {
  if (!move(game, picks)) return false;
  game.history.remember(game.cursor);
  game.moves.splice(game.cursor, Infinity, picks.slice());
  game.cursor++;
  return true;
}

export function navigate(game, action) {
  const cursor = game.history[action](game.cursor);
  if (cursor === undefined) return;
  const picks = game.moves[Math.min(cursor, game.cursor)];
  game.cursor = cursor;
  if (action === 'redo') move(game, picks);
  else {
    const cards = game.removed.pop();
    picks.forEach((fan, i) => game.piles[fan].push(cards[i]));
  }
  return picks;
}
