// Cards are suit-major, from ace to king. The last entry is always the top.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
export const deck = Array.from({ length: 52 }, (_, i) => i);
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));

// Keep pile identifiers stable across both variants and in the move log.
export const columns = [0, 1, 2, 3, 4, 5];
export const bases = [6, 7, 8, 9];
export const STOCK = 10, DRAWN = 11;
export const baseSuit = i => i - bases[0];
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
export const rulesFor = rules => ({ reserves: rules?.reserves === 6 ? 6 : 4 });
export const validRules = rules => [4, 6].includes(rules?.reserves) && Object.keys(rules).length === 1;
const reserve = (game, i) => columns.includes(i) && i < game.rules.reserves;
export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function deal(cards, rules) {
  const piles = Array.from({ length: DRAWN + 1 }, () => []);
  piles[STOCK] = cards.slice().reverse();
  return { piles, rules: rulesFor(rules) };
}

export function accepts(game, from, to, count = 1) {
  const { piles } = game;
  if (count !== 1) return false;
  if (from === STOCK) return to === DRAWN && !piles[DRAWN].length && !!piles[STOCK].length;
  if (from !== DRAWN && !reserve(game, from)) return false;
  const card = piles[from].at(-1);
  if (card === undefined) return false;
  const base = bases[suit(card)];
  if (rank(card) === piles[base].length + 1) return to === base;
  return from === DRAWN && reserve(game, to);
}

export const targets = (game, from) => [...bases, ...columns, DRAWN].filter(to => accepts(game, from, to));

export function move(game, from, to, count = 1) {
  if (!accepts(game, from, to, count)) return false;
  game.piles[to].push(game.piles[from].pop());
  return true;
}

function nextFoundation(game) {
  for (const from of [DRAWN, ...columns]) {
    const card = game.piles[from].at(-1);
    if (card === undefined) continue;
    const to = bases[suit(card)];
    if (accepts(game, from, to)) return [from, to];
  }
}

// Foundation moves only expose cards and advance suits. They cannot
// invalidate another legal foundation move in a single deck.
export function finishPlan(game) {
  if (game.piles[STOCK].length) return [];
  const trial = { ...game, piles: game.piles.map(pile => pile.slice()) };
  const plan = [];
  while (collected(trial) < deck.length) {
    const step = nextFoundation(trial);
    if (!step) return [];
    move(trial, ...step);
    plan.push(step);
  }
  return plan;
}

export function outcome(game) {
  if (collected(game) === deck.length) return 'won';
  if (game.piles[STOCK].length || game.piles[DRAWN].length || nextFoundation(game)) return null;
  return 'lost';
}
