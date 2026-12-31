// One deck. Index 0 is the bottom of a fan, the last card is exposed.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
export const deck = Array.from({ length: 52 }, (_, i) => i);
export const columns = [0, 1, 2, 3, 4, 5, 6];
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));
export const rulesFor = rules => ({ finish: rules?.finish === 'manual' ? 'manual' : 'auto' });
export const largest = ({ piles }) => Math.max(...piles.map(pile => pile.length));

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function deal(cards, rules) {
  const piles = columns.map(() => []);
  cards.forEach((card, i) => piles[i % 7].push(card));
  return { piles, rules: rulesFor(rules) };
}

export function accepts({ piles }, from, to) {
  if (!columns.includes(from) || !columns.includes(to) || from === to) return false;
  const a = piles[from].at(-1), b = piles[to].at(-1);
  return a !== undefined && b !== undefined && Math.abs(rank(a) - rank(b)) === 1;
}

export const targets = (game, from) => columns.filter(to => accepts(game, from, to));
const hasTransfer = game => columns.some(from => columns.some(to => accepts(game, from, to)));
export const canRotate = game => game.piles.every(pile => pile.length) && !hasTransfer(game);

export function outcome(game) {
  if (largest(game) === 52) return 'won';
  return game.piles.some(pile => !pile.length) && !hasTransfer(game) ? 'lost' : null;
}

// A same-fan entry records the special bottom-to-top action, never a drop.
export function move(game, from, to) {
  if (from === to) {
    if (!columns.includes(from) || game.piles[from].length < 2 || !canRotate(game)) return false;
    const pile = game.piles[from];
    pile.push(pile.shift());
  } else {
    if (!accepts(game, from, to)) return false;
    game.piles[to].push(game.piles[from].pop());
  }
  return true;
}

// Check both directions, trying the shorter finish first. A failed trial
// must leave every card, including the first legal moves, where it was.
export function finishPlan(game) {
  if (game.rules.finish !== 'auto') return [];
  const active = columns.filter(i => game.piles[i].length);
  if (active.length !== 2) return [];
  active.sort((a, b) => game.piles[a].length - game.piles[b].length);
  for (const from of active) {
    const to = active.find(i => i !== from);
    const trial = { piles: game.piles.map(pile => pile.slice()) };
    const plan = [];
    while (move(trial, from, to)) plan.push([from, to]);
    if (outcome(trial) === 'won') return plan;
  }
  return [];
}
