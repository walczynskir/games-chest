// Cards are suit-major, from ace to king. The last entry is always the top.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
export const deck = Array.from({ length: 52 }, (_, i) => i);
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));
export const columns = [0, 1, 2, 3, 4, 5, 6];
export const bases = [7, 8, 9, 10];
export const STOCK = 11, WASTE = 12;
export const baseSuit = i => i - bases[0];
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
const sources = [...columns, WASTE, ...bases];
const destinations = [...columns, ...bases];
export const rulesFor = rules => ({ draw: rules?.draw === 3 ? 3 : 1 });
export const validRules = rules => [1, 3].includes(rules?.draw) && Object.keys(rules).length === 1;

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function deal(cards, rules) {
  const piles = Array.from({ length: WASTE + 1 }, () => []);
  const stock = piles[STOCK] = cards.slice().reverse();
  for (const row of columns) {
    for (const i of columns.slice(row)) piles[i].push(stock.pop());
  }
  return { piles, hidden: columns.slice(), rules: rulesFor(rules) };
}

const fits = (card, onto) => rank(card) + 1 === rank(onto) && suit(card) % 2 !== suit(onto) % 2;

export function accepts({ piles, hidden }, from, to, count = 1) {
  if (!sources.includes(from) || !destinations.includes(to) || from === to ||
      !Number.isInteger(count) || count < 1) return false;
  const pile = piles[from];
  const first = pile.length - count;
  if (first < (hidden[from] ?? 0) || (count > 1 && !columns.includes(from))) return false;
  const card = pile[first];
  if (bases.includes(to)) {
    return count === 1 && suit(card) === baseSuit(to) && rank(card) === piles[to].length + 1;
  }
  for (let i = first + 1; i < pile.length; i++) if (!fits(pile[i], pile[i - 1])) return false;
  return piles[to].length ? fits(card, piles[to].at(-1)) : rank(card) === 13;
}

export const targets = (game, from, count) => destinations.filter(to => accepts(game, from, to, count));
export const canRecycle = ({ piles }) => !piles[STOCK].length && piles[WASTE].length > 0;

export function move(game, from, to, count = 1) {
  const { piles, hidden, rules } = game;
  if (from === STOCK && to === WASTE && count === 1) {
    if (piles[STOCK].length) piles[WASTE].push(...piles[STOCK].splice(-rules.draw).reverse());
    else if (canRecycle(game)) piles[STOCK] = piles[WASTE].splice(0).reverse();
    else return false;
    return true;
  }
  if (!accepts(game, from, to, count)) return false;
  piles[to].push(...piles[from].splice(-count));
  if (hidden[from] && hidden[from] === piles[from].length) hidden[from]--;
  return true;
}

// Never inspect a hidden card or turn the stock on the player's behalf.
// Advancing a suit cannot block another direct move to a foundation.
export function finishPlan(game) {
  if (game.hidden.some(Boolean) || game.piles[STOCK].length) return [];
  const trial = { ...game, hidden: game.hidden.slice(), piles: game.piles.map(p => p.slice()) };
  const plan = [];
  while (collected(trial) < deck.length) {
    const from = [...columns, WASTE].find(i => trial.piles[i].length &&
      accepts(trial, i, bases[suit(trial.piles[i].at(-1))]));
    if (from === undefined) return [];
    const step = [from, bases[suit(trial.piles[from].at(-1))], 1];
    move(trial, ...step);
    plan.push(step);
  }
  return plan;
}

export function outcome(game) {
  if (collected(game) === deck.length) return 'won';
  if (game.piles[STOCK].length || canRecycle(game)) return null;
  for (const from of sources) {
    const size = game.piles[from].length;
    const available = columns.includes(from) ? size - game.hidden[from] : Math.min(size, 1);
    for (let count = 1; count <= available; count++) {
      if (targets(game, from, count).some(to =>
        // Relocating an entire king column to a vacant column only swaps them.
        !columns.includes(from) || count < size || bases.includes(to) || game.piles[to].length)) return null;
    }
  }
  return 'lost';
}
