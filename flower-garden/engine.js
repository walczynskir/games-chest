// One deck. A pile runs from its first dealt card to its exposed end.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
const range = (n, start = 0) => Array.from({ length: n }, (_, i) => start + i);
export const deck = range(52);
export const columns = range(6);
export const bouquet = range(16, 6);
export const bases = range(4, 22);
export const baseSuit = i => i - bases[0];
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
const sources = [...columns, ...bouquet];
const destinations = [...bases, ...columns];

export function validDeck(cards) {
  return Array.isArray(cards) && cards.length === 52 && new Set(cards).size === 52 &&
    cards.every(card => deck.includes(card));
}

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export const rulesFor = rules => ({ auto: rules?.auto !== false });

export function deal(cards, rules) {
  const beds = columns.map(i => cards.slice(6 * i, 6 * i + 6));
  const flowers = cards.slice(36).map(card => [card]);
  return { piles: [...beds, ...flowers, ...bases.map(() => [])], rules: rulesFor(rules) };
}

// Any suffix of the exposed run may travel. A gap stops the run.
export function runLength(pile) {
  if (!pile.length) return 0;
  let n = 1;
  while (n < pile.length && rank(pile.at(-n - 1)) === rank(pile.at(-n)) + 1) n++;
  return n;
}

export function accepts({ piles }, from, to, count = 1) {
  if (from === to || !sources.includes(from) || !destinations.includes(to) ||
      !Number.isInteger(count) || count < 1 || count > runLength(piles[from])) return false;
  const card = piles[from].at(-count);
  if (bases.includes(to)) {
    return count === 1 && suit(card) === baseSuit(to) && rank(card) === piles[to].length + 1;
  }
  return !piles[to].length || rank(piles[to].at(-1)) === rank(card) + 1;
}

export function targets(game, from, count = 1) {
  return destinations.filter(to => accepts(game, from, to, count));
}

export function move(game, from, to, count = 1) {
  if (!accepts(game, from, to, count)) return false;
  game.piles[to].push(...game.piles[from].splice(-count));
  return true;
}

export function outcome(game) {
  if (collected(game) === 52) return 'won';
  for (const i of sources) {
    for (let n = 1; n <= runLength(game.piles[i]); n++) {
      if (targets(game, i, n).length) return null;
    }
  }
  return 'lost';
}

// Foundation moves only expose more sources. If no such move remains,
// completing this deal still requires a player's decision.
export function finishPlan(game) {
  if (!game.rules.auto) return [];
  const trial = { piles: game.piles.map(pile => pile.slice()) };
  const path = [];
  while (collected(trial) < 52) {
    const from = sources.find(i => trial.piles[i].length &&
      accepts(trial, i, bases[suit(trial.piles[i].at(-1))]));
    if (from === undefined) return [];
    const step = [from, bases[suit(trial.piles[from].at(-1))], 1];
    move(trial, ...step);
    path.push(step);
  }
  return path;
}
