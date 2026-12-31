// Cards 0..51 are suit-major. Aces start on the four foundations.
// Each joker has a fixed home. A joker's temporary value belongs to the
// position it occupies, never to its identity or to a particular suit.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = id => id % 13 + 1;
export const suit = id => Math.floor(id / 13);
export const joker = id => id === 52 || id === 53;
export const deck = Array.from({ length: 54 }, (_, i) => i);
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));
export const columns = deck.slice(0, 10);
export const bases = [10, 11, 12, 13];
export const reserves = [14, 15];
export const baseSuit = i => i - bases[0];
export const home = id => reserves[id - 52];
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
export const rulesFor = rules => ({ autoFinish: rules?.autoFinish !== false });
const destinations = [...bases, ...columns, ...reserves];

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function release(piles, column) {
  while (joker(piles[column].at(-1))) {
    const id = piles[column].pop();
    piles[home(id)].push(id);
  }
}

export function deal(cards, rules) {
  const piles = destinations.map(() => []);
  let slot = 0;
  for (const id of cards) {
    if (!joker(id) && rank(id) === 1) piles[bases[suit(id)]].push(id);
    else piles[slot++ % columns.length].push(id);
  }
  for (const i of columns) release(piles, i);
  return { piles, wild: {}, rules: rulesFor(rules) };
}

// A dealt joker is unassigned, even if the card above happens to fit.
export function accepts({ piles, wild }, from, to) {
  if (from === to || !destinations.includes(to)) return false;
  if (!columns.includes(from) && !reserves.includes(from)) return false;
  const id = piles[from].at(-1);
  if (id === undefined) return false;
  if (reserves.includes(to)) return columns.includes(from) && joker(id) && home(id) === to;
  if (bases.includes(to)) return !joker(id) && suit(id) === baseSuit(to) && rank(id) === piles[to].length + 1;
  const top = piles[to].at(-1);
  if (top === undefined) return !joker(id);
  const target = joker(top) ? wild?.[top] : { rank: rank(top), red: suit(top) % 2 };
  if (!target) return false;
  if (joker(id)) return reserves.includes(from) && target.rank >= 4;
  return rank(id) + 1 === target.rank && suit(id) % 2 !== target.red;
}

export const targets = (game, from) => destinations.filter(to => accepts(game, from, to));

export function move(game, from, to) {
  if (!accepts(game, from, to)) return false;
  const { piles, wild } = game;
  const card = piles[from].pop();
  if (joker(card) && columns.includes(to)) {
    const top = piles[to].at(-1);
    const target = joker(top) ? wild[top] : { rank: rank(top), red: suit(top) % 2 };
    wild[card] = { rank: target.rank - 1, red: 1 - target.red };
  }
  piles[to].push(card);
  if (columns.includes(from)) release(piles, from);
  for (const i of reserves) if (piles[i].length) delete wild[piles[i][0]];
  return true;
}

// Strip only exposed, retractable jokers for the mobility check. A transfer
// can use zero, one or both free jokers. Merely moving a joker out and back
// or moving a singleton to the next empty space cannot break a deadlock.
export function outcome(game) {
  if (collected(game) === 52) return 'won';
  const tops = columns.map(i => game.piles[i].findLastIndex(id => !joker(id)));
  const free = reserves.reduce((n, i) => n + game.piles[i].length, 0) +
    columns.reduce((n, i) => n + game.piles[i].length - 1 - tops[i], 0);
  for (const from of columns) {
    const id = game.piles[from][tops[from]];
    if (id === undefined) continue;
    if (game.piles[bases[suit(id)]].length + 1 === rank(id)) return null;
    for (const to of columns) {
      const onto = game.piles[to][tops[to]];
      if (onto === undefined) {
        if (tops[from] > 0) return null;
        continue;
      }
      const gap = rank(onto) - rank(id);
      if (gap > 0 && gap <= free + 1 && gap % 2 === (suit(id) + suit(onto)) % 2) return null;
    }
  }
  return 'lost';
}

// Foundation moves commute. No speculation about moving cards within
// the tableau, or taking a deployed joker back on the player's behalf.
export function finishPlan(game) {
  if (!game.rules.autoFinish) return [];
  const copy = structuredClone({ piles: game.piles, wild: game.wild });
  const plan = [];
  while (collected(copy) < 52) {
    const from = columns.find(i => {
      const id = copy.piles[i].at(-1);
      return id !== undefined && !joker(id) && accepts(copy, i, bases[suit(id)]);
    });
    if (from === undefined) return [];
    const to = bases[suit(copy.piles[from].at(-1))];
    move(copy, from, to);
    plan.push([from, to]);
  }
  return plan;
}
