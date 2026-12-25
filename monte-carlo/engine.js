// Each physical card has a unique ID, including both copies in Piątki.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = id => id % 13 + 1;
export const suit = id => Math.floor(id / 13) % 4;
export const cells = Array.from({ length: 20 }, (_, i) => i);
export const validRules = decks => decks === 1 || decks === 2;
export const validDeck = (cards, decks) => validRules(decks) && Array.isArray(cards) &&
  cards.length === decks * 52 && new Set(cards).size === cards.length &&
  cards.every(id => Number.isInteger(id) && id >= 0 && id < cards.length);

export function deal(cards, rules) {
  return { rules, table: cards.slice(0, 20), stock: cards.slice(20), removed: [] };
}

export function shuffle(decks) {
  const cards = Array.from({ length: decks * 52 }, (_, id) => id);
  // A full board with no pair cannot be compacted. Deal a playable opening.
  do {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
  } while (!hasPair(deal(cards, decks)));
  return cards;
}

export function accepts({ table }, a, b) {
  return a !== b && cells.includes(a) && cells.includes(b) &&
    table[a] != null && table[b] != null && rank(table[a]) === rank(table[b]) &&
    Math.abs(a % 5 - b % 5) <= 1 && Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) <= 1;
}

export const targets = (game, a) => cells.filter(b => accepts(game, a, b));
const hasPair = game => cells.some(a => cells.some(b => b > a && accepts(game, a, b)));

export function outcome(game) {
  if (game.stock.length === 0 && game.table.every(id => id == null)) return 'won';
  return hasPair(game) ? null : 'lost';
}

export function move(game, a, b) {
  if (!accepts(game, a, b)) return false;
  const { table, stock, removed } = game;
  removed.push(table[a], table[b]);
  table[a] = table[b] = null;
  if (!hasPair(game)) {
    const next = table.filter(id => id != null);
    next.push(...stock.splice(0, 20 - next.length));
    game.table = cells.map(i => next[i] ?? null);
  }
  return true;
}

// Only disjoint pairs commute. Leave even a winnable choice of partners
// to the player. A partial solution never changes the real position.
export function finishPlan({ stock, table }) {
  if (stock.length) return [];
  const trial = { stock: [], table: [...table], removed: [] };
  const plan = [];
  while (trial.table.some(id => id != null)) {
    let pair;
    for (const a of cells) {
      const options = targets(trial, a);
      if (options.length > 1) return [];
      if (options.length) pair ??= [a, options[0]];
    }
    if (!pair || !move(trial, ...pair)) return [];
    plan.push(pair);
  }
  return plan;
}
