// Card IDs distinguish the two copies. Piles run from bottom to top.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = card => card % 13 + 1;
export const suit = card => Math.floor(card / 13) % 4;
export const deck = Array.from({ length: 104 }, (_, i) => i);
export const validDeck = cards => Array.isArray(cards) && cards.length === deck.length &&
  new Set(cards).size === deck.length && cards.every(card => deck.includes(card));
export const columns = Array.from({ length: 12 }, (_, i) => i);
export const bases = Array.from({ length: 8 }, (_, i) => i + 12);
export const STOCK = 20, WASTE = 21, PASSES = 4;
export const baseSuit = i => (i - 12) % 4;
export const collected = ({ piles }) => bases.reduce((sum, i) => sum + piles[i].length, 0);
const sources = [...columns, WASTE];
const destinations = [...columns, ...bases];

export function shuffle() {
  const cards = deck.slice();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function rulesFor(options) {
  // Keep the original two-field format for deals without the preset.
  if (options?.easy === true) return { easy: true, kingsOnEmpty: false, unlimitedPasses: true };
  return {
    kingsOnEmpty: options?.kingsOnEmpty === true,
    unlimitedPasses: options?.unlimitedPasses === true,
  };
}

export function deal(cards, rules) {
  const piles = Array.from({ length: WASTE + 1 }, () => []);
  const stock = piles[STOCK] = cards.slice().reverse();
  const kings = new Set();
  // Fill the current vacancy immediately, including when a replacement
  // is itself an ace or a duplicate king.
  for (let slot = 0; slot < 60;) {
    const card = stock.pop();
    const color = suit(card);
    if (rank(card) === 1) {
      piles[bases.find(i => baseSuit(i) === color && !piles[i].length)].push(card);
    } else if (rank(card) === 13 && kings.has(color)) {
      stock.unshift(card);
    } else {
      if (rank(card) === 13) kings.add(color);
      piles[slot % columns.length].push(card);
      slot++;
    }
  }
  return { piles, pass: 1, rules: rulesFor(rules) };
}

export function accepts({ piles, rules }, from, to) {
  if (!sources.includes(from) || !destinations.includes(to) || from === to) return false;
  const card = piles[from].at(-1);
  if (card === undefined) return false;
  if (bases.includes(to)) return suit(card) === baseSuit(to) && rank(card) === piles[to].length + 1;
  const onto = piles[to].at(-1);
  if (onto === undefined) return from === WASTE || rules.easy === true || (rules.kingsOnEmpty && rank(card) === 13);
  return suit(card) === suit(onto) && rank(card) + 1 === rank(onto);
}

export const targets = (game, from) => destinations.filter(to => accepts(game, from, to));
export const canRecycle = ({ piles, pass, rules }) =>
  (pass < PASSES || rules.unlimitedPasses) && !piles[STOCK].length && piles[WASTE].length > 0;

// Only clear a position that can be won without drawing or rearranging cards.
// Equal foundations of one suit are interchangeable. Advancing either one
// cannot prevent another card of that rank from using the other foundation.
export function finishPlan(game) {
  if (game.piles[STOCK].length) return [];
  const piles = game.piles.map(pile => pile.slice());
  const trial = { ...game, piles };
  const moves = [];
  let remaining = deck.length - collected(game);
  while (remaining > 0) {
    const before = remaining;
    for (const from of sources) {
      if (!piles[from].length) continue;
      const to = bases.find(base => accepts(trial, from, base));
      if (to === undefined) continue;
      piles[to].push(piles[from].pop());
      moves.push([from, to]);
      remaining--;
    }
    if (remaining === before) return [];
  }
  return moves;
}

export function outcome(game) {
  if (collected(game) === deck.length) return 'won';
  const { piles } = game;
  if (piles[STOCK].length || canRecycle(game)) return null;
  // Moving a card between identical supports only swaps their roles.
  // Such shuttles cannot unlock anything on their own.
  for (const from of sources) {
    for (const to of targets(game, from)) {
      if (from === WASTE || bases.includes(to)) return null;
      // Shifting a lone card to another empty column uncovers nothing.
      if (!piles[to].length && piles[from].length === 1) continue;
      if (piles[from].at(-2) % 52 !== piles[to].at(-1) % 52) return null;
    }
  }
  return 'lost';
}

export function move(game, from, to) {
  const { piles } = game;
  if (from === STOCK && to === WASTE) {
    if (piles[STOCK].length) piles[WASTE].push(piles[STOCK].pop());
    else if (canRecycle(game)) {
      piles[STOCK] = piles[WASTE].splice(0).reverse();
      game.pass++;
    } else return false;
    return true;
  }
  if (!accepts(game, from, to) || outcome(game)) return false;
  piles[to].push(piles[from].pop());
  return true;
}
