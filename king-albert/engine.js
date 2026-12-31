// Cards are numbered A..K in each suit. The last element is exposed.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
const range = (n, start = 0) => Array.from({ length: n }, (_, i) => start + i);
export const deck = range(52);
export const columns = range(9);
export const bases = range(4, 9);
export const reserve = range(7, 13);
export const baseSuit = i => i - bases[0];
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
const sources = [...columns, ...reserve];
const destinations = [...bases, ...columns];

export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  deck.every(card => cards.includes(card));
export const rulesFor = rules => ({ autoFinish: rules?.autoFinish !== false });

export function deal(cards, rules) {
  if (!validDeck(cards)) throw new TypeError('Expected one complete deck');
  let offset = 0;
  const piles = columns.map(i => {
    const start = offset;
    offset += 9 - i;
    return cards.slice(start, offset);
  });
  piles.push(...bases.map(() => []), ...reserve.map(() => [cards[offset++]]));
  return { piles, rules: rulesFor(rules) };
}

export function shuffle() {
  const cards = deck.slice();
  // As in Bisley, avoid opening deals without even one legal action.
  do {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
  } while (outcome(deal(cards)) === 'lost');
  return cards;
}

export function accepts({ piles }, from, to) {
  if (from === to || !Number.isInteger(from) || !destinations.includes(to)) return false;
  const card = piles[from]?.at(-1);
  if (card === undefined) return false;
  if (bases.includes(to)) return suit(card) === baseSuit(to) && rank(card) === piles[to].length + 1;
  const onto = piles[to].at(-1);
  // The text explicitly limits an empty column to another column or the reserve.
  if (onto === undefined) return sources.includes(from);
  return suit(card) % 2 !== suit(onto) % 2 && rank(card) + 1 === rank(onto);
}

export const targets = (game, from) => destinations.filter(to => accepts(game, from, to));

export function outcome(game) {
  if (collected(game) === deck.length) return 'won';
  return game.piles.some((pile, from) => pile.length && destinations.some(to =>
    accepts(game, from, to))) ? null : 'lost';
}

export function move(game, from, to) {
  if (!accepts(game, from, to)) return false;
  game.piles[to].push(game.piles[from].pop());
  return true;
}

// There is only one possible foundation per card. A direct placement
// exposes a new source and never blocks another direct placement.
export function finishPlan(game) {
  if (!game.rules.autoFinish) return [];
  const trial = { piles: game.piles.map(pile => pile.slice()) };
  const moves = [];
  while (collected(trial) < deck.length) {
    const before = moves.length;
    for (const from of sources) {
      const card = trial.piles[from].at(-1);
      if (card === undefined) continue;
      const to = bases[suit(card)];
      if (move(trial, from, to)) moves.push([from, to]);
    }
    if (moves.length === before) return [];
  }
  return moves;
}
