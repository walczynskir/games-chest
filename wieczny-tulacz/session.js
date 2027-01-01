import { deal, move, shuffle, validDeck } from './engine.js';
import { createUndoHistory } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.1-7352a0d09184';

export const validId = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

// Store the deal and a single move list. Rebuild the undo/redo cursor by replaying
// legal actions so an imported or damaged save cannot introduce duplicate cards.
export function resume(data) {
  const { id, cards, moves, cursor } = data ?? {};
  if (!validId(id) || !validDeck(cards) || !Array.isArray(moves) ||
      !Number.isInteger(cursor) || cursor < 0 || cursor > moves.length) return newMatch();
  const state = deal(cards, data.rules);
  const history = createUndoHistory(null, Infinity);
  let current;
  for (const [i, step] of moves.entries()) {
    if (i === cursor) current = structuredClone(state);
    if (!Array.isArray(step) || step.length !== 2 || !move(state, ...step)) return newMatch();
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

export function act(game, from, to) {
  if (!move(game, from, to)) return false;
  game.history.remember(game.cursor);
  game.moves.splice(game.cursor, Infinity, [from, to]);
  game.cursor++;
  return true;
}

export function navigate(game, action) {
  const cursor = game.history[action](game.cursor);
  if (cursor === undefined) return;
  const [from, to] = game.moves[Math.min(cursor, game.cursor)];
  game.cursor = cursor;
  if (action === 'redo') {
    move(game, from, to);
    return [from, to];
  }
  Object.assign(game, deal(game.cards, game.rules));
  for (let i = 0; i < cursor; i++) move(game, ...game.moves[i]);
  return [to, from];
}

export function readSave(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}
