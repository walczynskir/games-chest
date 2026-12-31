// Cards are unique, numbered by suit in blocks of twelve. Top is last.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 12 + 1;
export const suit = card => Math.floor(card / 12);
export const double = value => (2 * value) % 13;
export const deck = Array.from({ length: 48 }, (_, i) => i);
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));
export const columns = [0, 1, 2, 3, 4, 5, 6];
export const BASE = 7, STOCK = 8, WASTE = 9, PASSES = 2;
const sources = [...columns, WASTE];
export const collected = game => game.piles[BASE].length;
export const required = game => double(rank(game.piles[BASE].at(-1)));
export const rulesFor = options => ({ autoFinish: options?.autoFinish !== false });

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function deal(cards, rules) {
  const piles = cards.slice(0, 8).map(card => [card]);
  piles.push(cards.slice(8).reverse(), []);
  return { piles, pass: 1, rules: rulesFor(rules) };
}

export function accepts(game, from, to) {
  if (!sources.includes(from)) return false;
  const card = game.piles[from].at(-1);
  if (card === undefined) return false;
  if (to === BASE) return rank(card) === required(game);
  if (from !== WASTE || !columns.includes(to)) return false;
  const support = game.piles[to].at(-1);
  return support === undefined || rank(support) === double(rank(card));
}

export const targets = (game, from) => [BASE, ...columns].filter(to => accepts(game, from, to));
export const canRecycle = ({ piles, pass }) =>
  pass < PASSES && !piles[STOCK].length && piles[WASTE].length > 0;

// The draw lands face up on the waste. Only a card with no placement
// may be buried. Exhaust the available foundation plays before drawing.
export function canDraw(game) {
  return (game.piles[STOCK].length > 0 || canRecycle(game)) &&
    !columns.some(i => accepts(game, i, BASE)) && !targets(game, WASTE).length;
}

export function outcome(game) {
  if (collected(game) === deck.length) return 'won';
  if (game.piles[STOCK].length || canRecycle(game)) return null;
  return sources.some(i => targets(game, i).length) ? null : 'lost';
}

export function move(game, from, to) {
  const { piles } = game;
  if (from === STOCK && to === WASTE) {
    if (!canDraw(game)) return false;
    if (piles[STOCK].length) piles[WASTE].push(piles[STOCK].pop());
    else {
      piles[STOCK] = piles[WASTE].splice(0).reverse();
      game.pass++;
    }
    return true;
  }
  if (!accepts(game, from, to)) return false;
  piles[to].push(piles[from].pop());
  return true;
}

// Prove a complete finish on a copy, trying alternate sources of equal
// rank when a choice would strand a buried card. Never draw or redeal.
export function finishPlan(game) {
  if (!game.rules.autoFinish || game.piles[STOCK].length) return [];
  const piles = game.piles.map(pile => pile.slice());
  const trial = { ...game, piles };
  const path = [];
  const dead = new Set();
  function search() {
    if (collected(trial) === deck.length) return true;
    const key = sources.map(i => piles[i].length).join(',');
    if (dead.has(key)) return false;
    for (const from of sources) {
      if (!move(trial, from, BASE)) continue;
      path.push([from, BASE]);
      if (search()) return true;
      piles[from].push(piles[BASE].pop());
      path.pop();
    }
    dead.add(key);
    return false;
  }
  return search() ? path : [];
}
