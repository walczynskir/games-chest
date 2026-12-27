// A card ID encodes one suit and a rank from ace (1) to king (13).
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = id => id % 13 + 1;
export const suit = id => Math.floor(id / 13);
export const deck = Object.freeze(Array.from({ length: 52 }, (_, id) => id));
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(id => deck.includes(id));
export const goal = 91;

export function score({ piles }) {
  let total = 0, aces = 0, kings = 0;
  for (const pile of piles) {
    const value = rank(pile.at(-1));
    total += value;
    if (value === 1) aces++;
    if (value === 13) kings++;
  }
  return { total, aces, kings, danger: aces >= 3 || kings >= 3 };
}

export function outcome(state) {
  const { danger, total } = score(state);
  // Only the opening position may show a triple. It must disappear immediately.
  if (danger) return state.turn === 0 ? null : 'lost';
  return total === goal ? 'won' : null;
}

export function deal(cards) {
  if (!validDeck(cards)) throw new TypeError('Expected a complete deck');
  const piles = Array.from({ length: 13 }, (_, i) => cards.slice(i * 4, i * 4 + 4));
  return { piles, turn: 0 };
}

// A move covers one top card. Four identical extremes or two simultaneous
// triples cannot be cleared in one move. A single opening triple is playable.
export function playableOpening(state) {
  const { aces, kings, danger, total } = score(state);
  return danger ? aces <= 3 && kings <= 3 && (aces < 3 || kings < 3) : total !== goal;
}

export function shuffle() {
  const cards = deck.slice();
  do {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    // A new game always offers a first move, never a free win.
  } while (!playableOpening(deal(cards)));
  return cards;
}

export function accepts(state, from, to) {
  return Number.isInteger(from) && Number.isInteger(to) && from !== to &&
    state.piles[from]?.length > 1 && state.piles[to]?.length > 0 && !outcome(state);
}

export function move(state, from, to) {
  if (!accepts(state, from, to)) return false;
  state.piles[to].push(state.piles[from].pop());
  state.turn++;
  return true;
}
