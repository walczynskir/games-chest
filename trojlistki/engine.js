// One deck. Each fan and foundation runs from bottom to top.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13);
export const deck = Array.from({ length: 52 }, (_, i) => i);
export const columns = Array.from({ length: 18 }, (_, i) => i);
export const bases = suits.map((_, i) => columns.length + i);
export const baseSuit = i => i - columns.length;
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
export const REDEAL = 'redeal';
export const PASSES = 3;
export const rulesFor = rules => ({ auto: rules?.auto !== false });
const permutation = (cards, source) => Array.isArray(cards) && cards.length === source.length &&
  new Set(cards).size === source.length && cards.every(card => source.includes(card));
export const validDeck = cards => permutation(cards, deck);

export function shuffle(source = deck) {
  const cards = source.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const fans = cards => columns.map(i => cards.slice(3 * i, 3 * i + 3));
export function deal(cards, rules) {
  return { piles: [...fans(cards), ...bases.map(() => [])], pass: 1, rules: rulesFor(rules) };
}

function fits(piles, card) {
  return card !== undefined && rank(card) === piles[bases[suit(card)]].length + 1;
}

export function accepts({ piles }, from, to) {
  if (from === to || !columns.includes(from)) return false;
  const card = piles[from].at(-1);
  if (card === undefined) return false;
  if (bases.includes(to)) return suit(card) === baseSuit(to) && fits(piles, card);
  return columns.includes(to) && piles[to].length > 0 && piles[to].length < 3 &&
    rank(card) === rank(piles[to].at(-1));
}
export function targets(state, from) {
  return [...bases, ...columns].filter(to => accepts(state, from, to));
}

// A transfer can leave a reversible pair. Until a new rank appears, only
// the (at most four) cards of the same rank compete for space. A run can
// be stripped if the other matching fans have enough spare slots.
export function hasProgress({ piles }) {
  for (const i of columns) {
    const pile = piles[i];
    const card = pile.at(-1);
    if (!pile.length) continue;
    if (fits(piles, card)) return true;
    let room = 0;
    for (const j of columns) {
      if (j !== i && rank(piles[j].at(-1)) === rank(card)) room += 3 - piles[j].length;
    }
    for (let depth = 1; depth <= room; depth++) {
      const next = pile.at(-1 - depth);
      if (next === undefined || rank(next) !== rank(card) || fits(piles, next)) return true;
    }
  }
  return false;
}

export const canRedeal = state => state.pass < PASSES && collected(state) < deck.length && !hasProgress(state);
export const outcome = state => collected(state) === deck.length ? 'won' :
  state.pass === PASSES && !hasProgress(state) ? 'lost' : null;
export const remaining = state => columns.flatMap(i => state.piles[i]);

export function move(state, from, to) {
  if (from === REDEAL) {
    if (!canRedeal(state) || !permutation(to, remaining(state))) return false;
    state.piles.splice(0, columns.length, ...fans(to));
    state.pass++;
  } else {
    if (!accepts(state, from, to) || outcome(state)) return false;
    state.piles[to].push(state.piles[from].pop());
  }
  return true;
}

// Foundations only grow. Simulate the entire finish before committing any part.
export function finishPlan(state) {
  if (!state.rules.auto) return [];
  const copy = { ...state, piles: state.piles.map(pile => pile.slice()) };
  const plan = [];
  while (collected(copy) < deck.length) {
    const from = columns.find(i => fits(copy.piles, copy.piles[i].at(-1)));
    if (from === undefined) return [];
    const to = bases[suit(copy.piles[from].at(-1))];
    if (!move(copy, from, to)) return [];
    plan.push([from, to]);
  }
  return plan;
}
