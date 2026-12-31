// IDs 0–51 in suit order. Each pile ends with its exposed card.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = id => id % 13 + 1;
export const suit = id => Math.floor(id / 13);
export const deck = Array.from({ length: 52 }, (_, i) => i);
export const columns = [0, 1, 2, 3, 4, 5, 6];
export const BASE = 7, STOCK = 8;
export const validDeck = cards => Array.isArray(cards) && cards.length === 52 &&
  new Set(cards).size === 52 && cards.every(id => deck.includes(id));
export const rulesFor = rules => ({ solvable: rules?.solvable === true });

export function deal(cards, rules) {
  const piles = columns.map(() => []);
  for (let i = 0; i < 35; i++) piles[i % 7].push(cards[i]);
  piles.push([cards[35]], cards.slice(36).reverse());
  return { piles, rules: rulesFor(rules) };
}

function playable(piles, i) {
  return Math.abs(rank(piles[i].at(-1)) - rank(piles[BASE].at(-1))) === 1;
}

export function accepts({ piles }, from, to) {
  if (to !== BASE) return false;
  if (from === STOCK) return piles[STOCK].length > 0 && !columns.some(i => playable(piles, i));
  return columns.includes(from) && playable(piles, from);
}

export function move(game, from, to) {
  if (!accepts(game, from, to)) return false;
  game.piles[to].push(game.piles[from].pop());
  return true;
}

export function outcome({ piles }) {
  if (piles[BASE].length === 52) return 'won';
  if (!piles[STOCK].length && !columns.some(i => playable(piles, i))) return 'lost';
  return null;
}

// A position is uniquely determined by the remaining heights and base rank
// for this deal. A search limit can skip a deal but never certifies a win.
function solve({ piles }, budget) {
  const tried = new Set();
  const route = [];
  function visit() {
    if (piles[BASE].length === 52) return true;
    if (--budget < 0) return false;
    const key = columns.map(i => piles[i].length).join('') + '/' +
      piles[STOCK].length + '/' + rank(piles[BASE].at(-1));
    if (tried.has(key)) return false;
    tried.add(key);
    const moves = columns.filter(i => playable(piles, i));
    if (!moves.length && piles[STOCK].length) moves.push(STOCK);
    for (const from of moves) {
      piles[BASE].push(piles[from].pop());
      route.push([from, BASE]);
      const won = visit();
      piles[from].push(piles[BASE].pop());
      if (won) return true;
      route.pop();
    }
    return false;
  }
  return visit() ? route : [];
}

export function finishPlan({ piles }) {
  // Never look through a face-down stock in a live game.
  if (piles[STOCK].length && columns.some(i => piles[i].length)) return [];
  return solve({ piles: piles.map(pile => pile.slice()) }, 20000);
}

export function shuffle(rules) {
  const cards = deck.slice();
  do {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
  } while (rules?.solvable && !solve(deal(cards), 1500).length);
  return cards;
}
